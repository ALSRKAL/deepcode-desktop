import nodeProcess from "node:process";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { ComputerUseRuntime, ComputerUseRuntimeContext } from "@zcode/zcode-cua";

/** 给模型看的失败原因；其余异常仍按内部错误处理。 */
export class ComputerStepError extends Error {}

export interface DesktopWindow {
  pid: number;
  windowId: number;
  /** 操作系统报告的进程或应用名，作为应用身份。 */
  process: string;
  /** 用户认识的名字，例如 "Calculator"。 */
  app: string;
  title: string;
  front: number;
  /** 图标定位键，格式与界面的 cuaAppKeyToIconRequest 一致。 */
  appKey: string;
}

export interface InstalledApp {
  name: string;
  pid: number;
  bundleId?: string;
  launchPath?: string;
}

export interface DeskElement {
  index: number;
  role: string;
  label: string;
  value: string;
  clickable: boolean;
  parent?: number;
}

export interface WindowState {
  stateId: string;
  tree: string;
  truncated: boolean;
  elements: DeskElement[];
  image?: { data: string; mimeType: string; width?: number; height?: number };
}

/** 工具提示、托盘占位等小窗口不是用户说的「应用窗口」。 */
const MIN_WINDOW_SIDE = 40;
/** 在屏幕上的窗口总排在最小化或其他桌面上的窗口之前。 */
const ON_SCREEN = 1_000_000;
/** 截图长边上限：够看清界面，又不会被后续压缩再缩一次、导致坐标对不上。 */
const SCREENSHOT_MAX_SIDE = 1280;
/** 表格类应用会暴露上万个单元格，读完要二十多秒；超过这个数只读开头，并补一张图。 */
const MAX_ELEMENTS = 1_500;
/** 引擎把没有编号的行也计入上限，因此留出余量判断内容是否被截断。 */
const TRUNCATED_LINES = MAX_ELEMENTS * 0.8;

/** 原生引擎的窄封装：只做类型收窄，不做任何平台判断。 */
export class ComputerDesk {

  constructor(
    private readonly runtime: ComputerUseRuntime,
    private readonly context: ComputerUseRuntimeContext,
    private readonly signal: AbortSignal,
    /** 进程对应的应用登记，跨调用保留：列出全部应用要一百多毫秒，不值得每一步都做。 */
    private readonly known: Map<number, InstalledApp | undefined> = new Map(),
  ) {}

  async call(toolName: string, args: Record<string, unknown> = {}): Promise<CallToolResult> {
    this.signal.throwIfAborted();
    const result = (await this.runtime.execute({
      toolName,
      arguments: args,
      context: this.context,
      signal: this.signal,
    })) as CallToolResult;
    if (result.isError) throw new ComputerStepError(describeFailure(result));
    return result;
  }

  async installed(): Promise<InstalledApp[]> {
    return parseList(await this.call("list_apps")).map((app) => ({
      name: text(app.name),
      pid: number(app.pid) ?? 0,
      ...(text(app.bundle_id) ? { bundleId: text(app.bundle_id) } : {}),
      ...(text(app.launch_path) ? { launchPath: text(app.launch_path) } : {}),
    }));
  }

  async windows(): Promise<DesktopWindow[]> {
    const listed = parseList(await this.call("list_windows")).flatMap((window) => {
      const pid = number(window.pid);
      const windowId = number(window.window_id);
      const bounds = record(window.bounds) ?? window;
      const visible =
        (number(bounds.width) ?? MIN_WINDOW_SIDE) >= MIN_WINDOW_SIDE &&
        (number(bounds.height) ?? MIN_WINDOW_SIDE) >= MIN_WINDOW_SIDE;
      if (pid === undefined || windowId === undefined || !visible) return [];
      const process = text(window.app_name);
      // macOS 会列出后台服务的内部窗口：不在屏幕上又没有标题的，用户看不到。
      if (window.is_on_screen === false && !text(window.title)) return [];
      return [{ pid, windowId, process, title: text(window.title), front: (window.is_on_screen === false ? 0 : ON_SCREEN) + (number(window.z_index) ?? 0) }];
    });
    if (listed.some((window) => !this.known.has(window.pid))) {
      const running = new Map(
        (await this.installed())
          .filter((app) => app.pid > 0 && (app.launchPath || app.bundleId))
          .map((app) => [app.pid, app]),
      );
      for (const window of listed) this.known.set(window.pid, running.get(window.pid));
    }
    // 有标题的窗口才是用户看得到的；整个应用都没有标题时仍保留，否则会误报「没有窗口」。
    const titled = new Set(listed.filter((window) => window.title).map((window) => window.pid));
    return listed
      .filter((window) => window.title || !titled.has(window.pid))
      .map((window) => {
        const app = this.known.get(window.pid);
        return {
          ...window,
          app: app?.name || window.process || "Unknown app",
          appKey: iconKey(app, window.process),
        };
      })
      .sort((a, b) => b.front - a.front);
  }

  /** macOS 未授权时窗口只是读出来是空的；不说明原因，模型会以为应用没有内容。 */
  async #requireAccess(): Promise<void> {
    const access = record((await this.call("request_access")).structuredContent);
    if (access?.granted === false) throw new ComputerStepError(accessNeeded("no permission"));
  }

  async observe(window: DesktopWindow, withImage: boolean): Promise<WindowState> {
    const result = await this.call("get_app_state", {
      app_ref: { pid: window.pid },
      window_id: window.windowId,
      include_screenshot: withImage,
      disable_diffing: true,
      max_elements: MAX_ELEMENTS,
      ...(withImage ? { max_dimension: SCREENSHOT_MAX_SIDE } : {}),
    });
    const state = record(result.structuredContent) ?? {};
    const image = result.content.find((block) => block.type === "image");
    const size = image ? pngSize(image.data) : undefined;
    const tree = result.content
      .flatMap((block) => (block.type === "text" ? [block.text] : []))
      .join("\n");
    const elements = (Array.isArray(state.elements) ? state.elements : []).flatMap(toElement);
    if (elements.length === 0) await this.#requireAccess();
    return {
      stateId: text(state.state_id),
      tree,
      truncated: tree.split("\n").length > TRUNCATED_LINES,
      elements,
      ...(image ? { image: { data: image.data, mimeType: image.mimeType, ...size } } : {}),
    };
  }
}

function iconKey(app: InstalledApp | undefined, process: string): string {
  // Linux 的 bundleId 是 desktop 文件名，不是 macOS 的应用标识。
  if (app?.bundleId && nodeProcess.platform === "darwin") return `darwin:${app.bundleId.toLowerCase()}`;
  if (app?.launchPath && /^[a-z]:\\/iu.test(app.launchPath)) {
    return `windows-exe:${app.launchPath.toLowerCase()}`;
  }
  return `linux-exe:${app?.launchPath || process || "unknown"}`;
}

function toElement(value: unknown): DeskElement[] {
  const element = record(value);
  const index = number(element?.element_index);
  if (!element || index === undefined) return [];
  const actions = Array.isArray(element.actions) ? element.actions.map(String) : [];
  const parent = number(element.parent_index);
  return [
    {
      index,
      role: text(element.role),
      label: text(element.label),
      value: text(element.value),
      clickable: actions.some((action) => /click|press|activate|invoke|toggle|select/iu.test(action)),
      ...(parent === undefined ? {} : { parent }),
    },
  ];
}

function accessNeeded(detail: string): string {
  return `The system does not allow controlling apps yet. Ask the user to open Settings > Computer Use in this app and grant the permission. (${detail})`;
}

function describeFailure(result: CallToolResult): string {
  const message = result.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("\n")
    .trim();
  const code = text(record(result._meta)?.errorCode) || text(record(result.structuredContent)?.code);
  if (/permission|not trusted|screen recording|accessibility access/iu.test(`${message} ${code}`)) {
    return accessNeeded(message.slice(0, 200));
  }
  return message || "The step could not be done.";
}

function parseList(result: CallToolResult): Record<string, unknown>[] {
  const body = result.content.find((block) => block.type === "text");
  try {
    const value: unknown = JSON.parse(body?.type === "text" ? body.text : "[]");
    return Array.isArray(value) ? value.flatMap((item) => {
      const entry = record(item);
      return entry ? [entry] : [];
    }) : [];
  } catch {
    return [];
  }
}

/** PNG 头里的真实像素尺寸；坐标必须按图片本身，而不是按窗口大小。 */
function pngSize(data: string): { width: number; height: number } | undefined {
  const header = Buffer.from(data.slice(0, 44), "base64");
  if (header.length < 24 || header.toString("latin1", 1, 4) !== "PNG") return undefined;
  return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function number(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

import { setTimeout as delay } from "node:timers/promises";
import { normalizeComputerAppName, type ComputerToolInput } from "@zcode/shared/computer-tool";
import {
  ComputerStepError,
  type ComputerDesk,
  type DeskElement,
  type DesktopWindow,
  type InstalledApp,
  type WindowState,
} from "./computer-tool-desk.js";
import { toEngineChord } from "./computer-tool-keys.js";
import {
  appLabel,
  canFind,
  elementOf,
  elementTarget,
  hasTarget,
  launchTarget,
  listApps,
  toTarget,
  type Target,
} from "./computer-tool-support.js";
import {
  appIdentity,
  findAppWindows,
  findInstalledApp,
  isOwnWindow,
  isTerminalWindow,
  parseElementNumber,
  pickWindow,
} from "./computer-tool-target.js";
import { hasLittleContent, readableLines, renderContent } from "./computer-tool-view.js";

/** 动作之后界面更新、对话框弹出所需的时间。 */
const SETTLE_MS = 350;
const POLL_MS = 500;
const TEXT_WAIT_MS = 15_000;
const PLAIN_WAIT_MS = 2_000;
const LAUNCH_WAIT_MS = 15_000;
/** 启动画面没有内容；真正的窗口出现前最多再等这么久。 */
const SPLASH_WAIT_MS = 10_000;
const DEFAULT_SCROLL_STEPS = 5;

export interface ComputerToolOutput {
  text: string;
  isError?: boolean;
  image?: { data: string; mimeType: string };
  /** 工具卡显示的应用名与图标来源。 */
  app?: { appKey: string; displayName: string };
}

/** 读取界面是最慢的一步；刚看过的内容直接用，过久则界面可能已被用户改动。 */
const FRESH_MS = 15_000;

interface Shown {
  at: number;
  windowId: number;
  state: WindowState;
}

/** 一个会话的桌面操作状态：模型最后看到的窗口，以及用户批准的名字各指哪个应用。 */
export class ComputerToolSession {
  readonly knownApps = new Map<number, InstalledApp | undefined>();
  readonly #identities = new Map<string, string>();
  /** 只读得到开头、或不暴露内容的窗口：直接连图一起读，不必先读一遍才发现需要图。 */
  readonly #needsPicture = new Set<number>();
  readonly #currentWindow = new Map<string, number>();
  #shown: Shown | undefined;
  /** 当前应用的全部窗口；结果里点明其余窗口，否则模型看不到挡在前面的对话框。 */
  #appWindows: readonly DesktopWindow[] = [];

  constructor(private readonly platform: string = process.platform) {}

  async run(desk: ComputerDesk, input: ComputerToolInput): Promise<ComputerToolOutput> {
    let window: DesktopWindow | undefined;
    try {
      if (input.action === "apps") return { text: listApps(await desk.windows()) };
      if (!input.app) throw new ComputerStepError(`${input.action} needs app, the app's name.`);
      const windows = await desk.windows();
      if (input.action === "open") return await this.#open(desk, input.app, windows, input.window);
      window = this.#resolve(windows, input.app, input.window);
      if (input.action === "read") return await this.#show(desk, window, undefined, { filter: input.text });
      if (input.action === "screenshot") return await this.#show(desk, window, undefined, { image: true });
      if (input.action === "wait") return await this.#wait(desk, window, input.text);
      const before = this.#shown?.windowId === window.windowId ? this.#shown.state.tree : undefined;
      const done = await this.#act(desk, window, input);
      return await this.#afterAction(desk, window, windows, done, before, input.x !== undefined);
    } catch (error) {
      if (!(error instanceof ComputerStepError)) throw error;
      // 失败时直接附上窗口现在的样子，模型不必再读一次才能改正。
      const now = window
        ? await this.#show(desk, window, error.message).catch(() => undefined)
        : undefined;
      return { ...(now ?? { text: error.message }), isError: true };
    }
  }

  #resolve(windows: readonly DesktopWindow[], name: string, title?: string): DesktopWindow {
    const key = normalizeComputerAppName(name);
    const matches = findAppWindows(windows, name, this.#identities.get(key));
    if (matches.length === 0) {
      throw new ComputerStepError(`"${name}" has no open window. Use open to start it, or apps to see what is open.`);
    }
    const identity = appIdentity(matches[0]!);
    const window = pickWindow(matches, title, this.#currentWindow.get(identity));
    if (isOwnWindow(window)) {
      throw new ComputerStepError("DeepCode Studio cannot operate its own window.");
    }
    this.#identities.set(key, identity);
    this.#appWindows = matches;
    return window;
  }

  async #open(
    desk: ComputerDesk,
    name: string,
    windows: readonly DesktopWindow[],
    title?: string,
  ): Promise<ComputerToolOutput> {
    const key = normalizeComputerAppName(name);
    if (findAppWindows(windows, name, this.#identities.get(key)).length > 0) {
      const window = this.#resolve(windows, name, title);
      // 提到最前只是方便用户看；窗口管理器拒绝时仍可在后台操作。
      await desk.call("bring_to_front", { pid: window.pid, window_id: window.windowId }).catch(() => undefined);
      return await this.#show(desk, window, "It is open.");
    }
    const app = findInstalledApp(await desk.installed(), name);
    await desk.call("launch_app", launchTarget(app));
    const known = new Set(windows.map((window) => window.windowId));
    let deadline = Date.now() + LAUNCH_WAIT_MS;
    let splash: DesktopWindow | undefined;
    while (Date.now() < deadline) {
      await delay(POLL_MS);
      const fresh = (await desk.windows()).filter((window) => !known.has(window.windowId));
      if (fresh.length === 0) continue;
      const named = findAppWindows(fresh, name, undefined);
      const opened = named[0] ?? (fresh.length === 1 ? fresh[0] : undefined);
      if (!opened) continue;
      this.#identities.set(key, appIdentity(opened));
      const window = this.#resolve([opened], name);
      await delay(SETTLE_MS);
      // 启动画面随时会消失，此时的读取失败不是错误。
      const state = await desk.observe(window, false).catch(() => undefined);
      if (state && !hasLittleContent(state)) return await this.#withPicture(desk, window, state, "Opened.");
      if (!splash) deadline = Date.now() + SPLASH_WAIT_MS;
      splash = window;
    }
    if (splash) return await this.#show(desk, splash, "Opened.");
    throw new ComputerStepError(`${app.name} was started but shows no window yet. Use read in a moment.`);
  }

  async #act(desk: ComputerDesk, window: DesktopWindow, input: ComputerToolInput): Promise<string> {
    if (isTerminalWindow(window)) {
      throw new ComputerStepError("Terminals can only be read here. Run commands with Bash.");
    }
    const at = { app_ref: { pid: window.pid }, window_id: window.windowId };
    switch (input.action) {
      case "click": {
        const point = await this.#target(desk, window, input);
        await desk.call("left_click", {
          ...at,
          target: point.wire,
          mouse_button: input.button ?? "left",
          click_count: input.clicks ?? 1,
        });
        return `Clicked ${point.name}.`;
      }
      case "type": {
        if (input.text === undefined) throw new ComputerStepError("type needs text.");
        const point = hasTarget(input) ? await this.#target(desk, window, input) : undefined;
        await desk.call("type", {
          ...at,
          text: input.text,
          ...(point ? { target: point.wire } : {}),
          ...(input.replace ? { replace: true } : {}),
        });
        if (input.submit) await desk.call("key", { ...at, text: "return" });
        return point ? `Typed into ${point.name}.` : "Typed.";
      }
      case "press": {
        if (!input.key) throw new ComputerStepError("press needs key.");
        await desk.call("key", { ...at, text: toEngineChord(input.key, this.platform) });
        return `Pressed ${input.key}.`;
      }
      case "scroll": {
        const point = hasTarget(input) ? await this.#target(desk, window, input) : undefined;
        await desk.call("scroll", {
          ...at,
          ...(point ? { target: point.wire } : {}),
          scroll_direction: input.direction ?? "down",
          scroll_amount: input.amount ?? DEFAULT_SCROLL_STEPS,
        });
        return `Scrolled ${input.direction ?? "down"}.`;
      }
      case "drag": {
        const [from, to] = await this.#dragEnds(desk, window, input);
        await desk.call("left_click_drag", { ...at, from_target: from.wire, to: to.wire });
        return `Dragged ${from.name} to ${to.name}.`;
      }
      default:
        throw new ComputerStepError(`${input.action} is not supported.`);
    }
  }

  async #target(desk: ComputerDesk, window: DesktopWindow, input: Pick<ComputerToolInput, "target" | "nth" | "x" | "y">) {
    if (!input.target) return this.#point(window, input.x, input.y);
    const state = await this.#stateFor(desk, window, input.target, input.nth);
    return elementTarget(state, input.target, input.nth);
  }

  /** 编号只对模型看到的那次内容有效；按文字找时，内容过旧或找不到才重新读窗口。 */
  async #stateFor(desk: ComputerDesk, window: DesktopWindow, target: string, nth?: number): Promise<WindowState> {
    if (parseElementNumber(target) === undefined) {
      const shown = this.#shown;
      if (shown?.windowId === window.windowId && Date.now() - shown.at < FRESH_MS && canFind(shown.state, target, nth)) {
        return shown.state;
      }
      const state = await desk.observe(window, false);
      this.#remember(window, state);
      return state;
    }
    if (this.#shown?.windowId !== window.windowId) {
      throw new ComputerStepError("The numbers you have are from another window. These are the current ones.");
    }
    return this.#shown.state;
  }

  #point(window: DesktopWindow, x: number | undefined, y: number | undefined) {
    if (x === undefined || y === undefined) {
      throw new ComputerStepError("Say which element: target, or x and y from the last screenshot.");
    }
    if (this.#shown?.windowId !== window.windowId || !this.#shown.state.image) {
      throw new ComputerStepError("x and y need a current picture. Use screenshot first.");
    }
    return { name: `at ${x}, ${y}`, wire: { type: "coordinate", x, y } as Record<string, unknown> };
  }

  /** 拖拽只认像素，因此两端都换算自同一张截图；元素先按模型看到的内容确认，再到新截图里找同一个。 */
  async #dragEnds(desk: ComputerDesk, window: DesktopWindow, input: ComputerToolInput) {
    const ends = [
      { target: input.target, nth: input.nth, x: input.x, y: input.y },
      { target: input.to, nth: undefined, x: input.to_x, y: input.to_y },
    ] as const;
    const chosen: (DeskElement | undefined)[] = [];
    for (const end of ends) {
      if (!end.target) this.#point(window, end.x, end.y);
      chosen.push(end.target ? elementOf(await this.#stateFor(desk, window, end.target), end.target, end.nth) : undefined);
    }
    if (chosen.every((element) => element === undefined)) {
      return ends.map((end) => this.#point(window, end.x, end.y)) as [Target, Target];
    }
    const state = await desk.observe(window, true);
    this.#remember(window, state);
    return ends.map((end, position) => {
      const element = chosen[position];
      if (!element) return this.#point(window, end.x, end.y);
      const same = state.elements.find(
        (candidate) => candidate.index === element.index && candidate.role === element.role && candidate.label === element.label,
      );
      if (!same) throw new ComputerStepError("The window changed before the drag. Nothing was moved.");
      return toTarget(state, same);
    }) as [Target, Target];
  }

  async #wait(desk: ComputerDesk, window: DesktopWindow, text: string | undefined): Promise<ComputerToolOutput> {
    if (!text) {
      await delay(PLAIN_WAIT_MS);
      return await this.#show(desk, window, undefined);
    }
    const wanted = text.toLowerCase();
    const deadline = Date.now() + TEXT_WAIT_MS;
    for (;;) {
      const state = await desk.observe(window, false);
      if (readableLines(state.tree).join("\n").toLowerCase().includes(wanted)) {
        return this.#output(window, state, `"${text}" is there.`);
      }
      if (Date.now() >= deadline) {
        throw new ComputerStepError(`"${text}" did not appear in ${TEXT_WAIT_MS / 1000} seconds.`);
      }
      await delay(POLL_MS);
    }
  }

  async #afterAction(
    desk: ComputerDesk,
    window: DesktopWindow,
    before: readonly DesktopWindow[],
    done: string,
    previousTree: string | undefined,
    image: boolean,
  ): Promise<ComputerToolOutput> {
    await delay(SETTLE_MS);
    const known = new Set(before.map((item) => item.windowId));
    const now = await desk.windows();
    const own = now.filter((item) => item.pid === window.pid || appIdentity(item) === appIdentity(window));
    this.#appWindows = own;
    const opened = own.find((item) => !known.has(item.windowId));
    const next = opened ?? own.find((item) => item.windowId === window.windowId) ?? own[0];
    const elsewhere = now.filter((item) => !known.has(item.windowId) && !own.includes(item));
    const notes = [done];
    if (elsewhere.length > 0) {
      notes.push(`Another app opened a window: ${elsewhere.map((item) => `${item.app} "${item.title}"`).join(", ")}.`);
    }
    if (!next) return { text: `${notes.join(" ")} The app has no open window now.`, app: appLabel(window) };
    if (opened) notes.push("A new window opened; this is it.");
    else if (next.windowId !== window.windowId) notes.push("That window closed; this is the app's other window.");
    const state = await desk.observe(next, image || this.#needsPicture.has(next.windowId));
    if (!opened && previousTree !== undefined && previousTree === state.tree) {
      notes.push("The content did not change.");
    }
    return await this.#withPicture(desk, next, state, notes.join(" "));
  }

  async #show(
    desk: ComputerDesk,
    window: DesktopWindow,
    note: string | undefined,
    options: { image?: boolean; filter?: string } = {},
  ): Promise<ComputerToolOutput> {
    const state = await desk.observe(window, options.image === true || this.#needsPicture.has(window.windowId));
    return await this.#withPicture(desk, window, state, note, options.filter);
  }

  /** 应用不暴露界面内容时，文字没有用，自动补一张图。 */
  async #withPicture(
    desk: ComputerDesk,
    window: DesktopWindow,
    state: WindowState,
    note: string | undefined,
    filter?: string,
  ): Promise<ComputerToolOutput> {
    const poor = state.truncated || hasLittleContent(state);
    if (poor) this.#needsPicture.add(window.windowId);
    else this.#needsPicture.delete(window.windowId);
    const seen = poor && !state.image ? await desk.observe(window, true) : state;
    return this.#output(window, seen, note, filter);
  }

  #remember(window: DesktopWindow, state: WindowState): void {
    this.#shown = { at: Date.now(), windowId: window.windowId, state };
  }

  #output(window: DesktopWindow, state: WindowState, note?: string, filter?: string): ComputerToolOutput {
    this.#remember(window, state);
    this.#currentWindow.set(appIdentity(window), window.windowId);
    const { image } = state;
    const others = this.#appWindows
      .filter((item) => item.windowId !== window.windowId && item.title)
      .map((item) => `"${item.title}"`);
    const lines = [
      ...(note ? [note] : []),
      `App: ${window.app}`,
      `Window: "${window.title}"`,
      ...(others.length > 0 ? [`Other windows of this app: ${others.join(", ")}. Use window to switch.`] : []),
      ...(image?.width ? [`Picture: ${image.width}x${image.height} pixels; x and y count in these pixels.`] : []),
      "",
      renderContent(state, filter),
    ];
    return {
      text: lines.join("\n"),
      app: appLabel(window),
      ...(image ? { image: { data: image.data, mimeType: image.mimeType } } : {}),
    };
  }
}

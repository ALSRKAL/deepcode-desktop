import { normalizeComputerAppName } from "@zcode/shared/computer-tool";
import { isTerminalAppName } from "@zcode/zcode-cua";
import {
  ComputerStepError,
  type DeskElement,
  type DesktopWindow,
  type InstalledApp,
} from "./computer-tool-desk.js";

/** 本应用自己的窗口：模型若能点它，就能替用户批准自己的请求。 */
const OWN_APP = /^deep\s?code[\s-]?studio(?:\.exe)?$/iu;
const MIN_PARTIAL_NAME = 3;
const MAX_LISTED = 8;

export function isOwnWindow(window: Pick<DesktopWindow, "app" | "process">): boolean {
  return OWN_APP.test(window.app) || OWN_APP.test(window.process);
}

export function isTerminalWindow(window: Pick<DesktopWindow, "app" | "process">): boolean {
  return isTerminalAppName(window.app) || isTerminalAppName(window.process);
}

/** 应用身份：同一个可执行程序的所有窗口。用户批准的名字绑定到它。 */
export function appIdentity(window: DesktopWindow): string {
  return normalizeComputerAppName(window.process || window.app);
}

/** 进程名常写成 "text-editor.exe"，用户和模型说的是 "Text Editor"。 */
const searchable = (name: string): string =>
  normalizeComputerAppName(name.replace(/\.(?:exe|app)$/iu, "").replace(/[-_]+/gu, " "));

function matchRank(names: readonly string[], wanted: string): number {
  const known = names.map(searchable).filter(Boolean);
  if (known.includes(wanted)) return 2;
  if (wanted.length < MIN_PARTIAL_NAME) return 0;
  return known.some((name) => name.length >= MIN_PARTIAL_NAME && (name.includes(wanted) || wanted.includes(name)))
    ? 1
    : 0;
}

function best<T>(items: readonly T[], names: (item: T) => string[], wanted: string): T[] {
  const ranked = items.map((item) => ({ item, rank: matchRank(names(item), wanted) }));
  const top = Math.max(0, ...ranked.map((entry) => entry.rank));
  return top === 0 ? [] : ranked.filter((entry) => entry.rank === top).map((entry) => entry.item);
}

/** 按名字找已打开的应用；名字含糊时要求模型写清楚，不替它挑。 */
export function findAppWindows(
  windows: readonly DesktopWindow[],
  name: string,
  boundIdentity: string | undefined,
): DesktopWindow[] {
  if (boundIdentity) return windows.filter((window) => appIdentity(window) === boundIdentity);
  const matches = best(windows, (window) => [window.app, window.process], searchable(name));
  const apps = new Map(matches.map((window) => [appIdentity(window), window.app]));
  if (apps.size > 1) {
    throw new ComputerStepError(
      `Several open apps match "${name}": ${[...apps.values()].join(", ")}. Use the full name.`,
    );
  }
  return matches;
}

/** 只从系统登记的应用里选；模型给的字符串永远不会被当成命令执行。 */
export function findInstalledApp(apps: readonly InstalledApp[], name: string): InstalledApp {
  const launchable = apps.filter((app) => app.launchPath || app.bundleId);
  const matches = best(launchable, (app) => [app.name], searchable(name));
  // 同名登记项（例如「新窗口」变体）取系统列出的第一个。
  const byName = new Map([...matches].reverse().map((app) => [normalizeComputerAppName(app.name), app]));
  if (byName.size === 1) return [...byName.values()][0]!;
  if (byName.size > 1) {
    const names = [...byName.values()].slice(0, MAX_LISTED).map((app) => app.name);
    throw new ComputerStepError(`Several installed apps match "${name}": ${names.join(", ")}. Use the full name.`);
  }
  throw new ComputerStepError(`No installed app is called "${name}".`);
}

export function pickWindow(
  windows: readonly DesktopWindow[],
  title: string | undefined,
  currentId: number | undefined,
): DesktopWindow {
  if (title) {
    const wanted = title.toLowerCase();
    const match = windows.find((window) => window.title.toLowerCase().includes(wanted));
    if (match) return match;
    throw new ComputerStepError(
      `No window title contains "${title}". Its windows: ${windows.map((window) => `"${window.title}"`).join(", ")}.`,
    );
  }
  return windows.find((window) => window.windowId === currentId) ?? windows[0]!;
}

/** `[12]` 形式的元素编号。裸数字按可见文字处理：计算器上的 "7" 是按键，不是第 7 个元素。 */
export function parseElementNumber(target: string): number | undefined {
  const match = /^\[(\d{1,6})\]/u.exec(target.trim());
  return match ? Number(match[1]) : undefined;
}

const comparable = (value: string): string =>
  value.normalize("NFKC").replace(/[_\u200e\u200f\u2026]|\.{3}$/gu, "").replace(/\s+/gu, " ").trim().toLowerCase();

export function describeElement(element: DeskElement): string {
  return `${element.role || "element"} "${element.label || element.value}" [${element.index}]`;
}

export function findElement(
  elements: readonly DeskElement[],
  target: string,
  nth: number | undefined,
): DeskElement {
  // 也接受内容里的写法：button "Save"。
  const quoted = /^([^"“”]*)["“](.+)["”]\s*(?:\[\d+\])?$/u.exec(target.trim());
  const role = comparable(quoted?.[1] ?? "");
  const wanted = comparable(quoted?.[2] ?? target);
  const pool = role ? elements.filter((element) => comparable(element.role).includes(role)) : elements;
  const names = (element: DeskElement) => [comparable(element.label), comparable(element.value)];
  let matches = pool.filter((element) => names(element).includes(wanted));
  if (matches.length === 0 && wanted) {
    matches = pool.filter((element) => names(element).some((name) => name.includes(wanted)));
  }
  matches = withoutWrappers(matches, elements);
  if (matches.length === 0) {
    const bare = /^\d+$/u.test(target.trim()) ? ` For element number ${target.trim()} write "[${target.trim()}]".` : "";
    throw new ComputerStepError(`Nothing in the window is called "${target}".${bare}`);
  }
  if (nth !== undefined) {
    const chosen = matches[nth - 1];
    if (chosen) return chosen;
    throw new ComputerStepError(`Only ${matches.length} elements match "${target}".`);
  }
  if (matches.length > 1) {
    const listed = matches.slice(0, MAX_LISTED).map(describeElement).join(", ");
    throw new ComputerStepError(`Several elements match "${target}": ${listed}. Use the number, such as "[${matches[0]!.index}]".`);
  }
  return matches[0]!;
}

/** 工具包常把同名按钮套两层；能点的那一层才是用户看到的按钮。 */
function withoutWrappers(matches: DeskElement[], all: readonly DeskElement[]): DeskElement[] {
  if (matches.length < 2) return matches;
  const parents = new Map(all.map((element) => [element.index, element.parent]));
  const isInside = (inner: number, outer: number): boolean => {
    let current = parents.get(inner);
    for (let depth = 0; current !== undefined && depth < 64; depth += 1) {
      if (current === outer) return true;
      current = parents.get(current);
    }
    return false;
  };
  const dropped = new Set<number>();
  for (const outer of matches) {
    for (const inner of matches) {
      if (outer === inner || !isInside(inner.index, outer.index)) continue;
      dropped.add(outer.clickable && !inner.clickable ? inner.index : outer.index);
    }
  }
  return matches.filter((element) => !dropped.has(element.index));
}

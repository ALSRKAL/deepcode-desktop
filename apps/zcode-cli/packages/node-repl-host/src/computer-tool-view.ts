import type { WindowState } from "./computer-tool-desk.js";

const MAX_LINES = 220;
const MAX_CHARS = 9_000;
const MAX_LINE_CHARS = 400;
const MAX_INDENT = 6;
/** 可辨认的内容少于这个数，说明应用没有暴露界面，只能看图。 */
const MIN_READABLE_LINES = 3;
/** 菜单栏把所有未打开的菜单都列出来；菜单行超过这个数就只留菜单名。 */
const MAX_MENU_LINES = 40;
const MENU = /^(?:\[\d+\] )?(?:AX)?menu(?: |$)/iu;
const MENU_CONTENT = /^(?:\[\d+\] )?(?:(?:check |radio )?menu ?item|menu|AXMenu|AXMenuItem|separator)(?: |$)/iu;
const EMPTY_CONTAINER = /^(?:\[\d+\] )?(?:generic|panel|filler|group|pane|unknown|section|AXGroup|AXUnknown)(?:(?: =)? "")?$/iu;

/**
 * 把无障碍树整理成模型读得懂的内容：去掉动作清单、空容器和重复文字。
 * 原始树里动作名占了大半篇幅，对选择元素没有帮助。
 */
interface Line {
  depth: number;
  text: string;
}

export function readableLines(tree: string): string[] {
  return parseLines(tree).map(printLine);
}

const printLine = (line: Line): string => `${"  ".repeat(Math.min(line.depth, MAX_INDENT))}${line.text}`;

function withoutClosedMenus(lines: readonly Line[]): Line[] {
  if (lines.filter((line) => MENU_CONTENT.test(line.text)).length <= MAX_MENU_LINES) return [...lines];
  const kept: Line[] = [];
  let menu: Line | undefined;
  for (const line of lines) {
    if (menu && line.depth > menu.depth && MENU_CONTENT.test(line.text)) continue;
    menu = MENU.test(line.text) ? line : undefined;
    kept.push(line);
  }
  return kept;
}

function parseLines(tree: string): Line[] {
  const lines: Line[] = [];
  const indents: number[] = [];
  let previous = "";
  for (const raw of tree.split("\n")) {
    if (!raw.trim() || raw.startsWith("window_id=")) continue;
    const indent = raw.length - raw.trimStart().length;
    const text = raw
      .trim()
      .replace(/^- /u, "")
      .replace(/\s*\[actions=\[[^\]]*\]\]/gu, "")
      .replace(/^(?:label|text|static text|AXStaticText) = "/u, '"')
      // 不是滑块却带 0.0 的数值，是工具包的占位，不是内容。
      .replace(/^(?!.*(?:slider|spin|progress|scroll)).*$/iu, (line) => line.replace(/ value="[01]\.0"$/u, ""))
      .slice(0, MAX_LINE_CHARS)
      .trim();
    if (!text || EMPTY_CONTAINER.test(text)) continue;
    // 按钮下面紧跟着同样文字的标签，重复一遍没有信息量。
    if (text.startsWith('"') && previous.endsWith(text)) continue;
    while (indents.length > 0 && indents.at(-1)! >= indent) indents.pop();
    lines.push({ depth: indents.length, text });
    indents.push(indent);
    previous = text;
  }
  return lines;
}

export function hasLittleContent(state: WindowState): boolean {
  return readableLines(state.tree).length < MIN_READABLE_LINES;
}

export function renderContent(state: WindowState, filter: string | undefined): string {
  const all = parseLines(state.tree);
  const wanted = filter?.toLowerCase();
  const visible = wanted ? all : withoutClosedMenus(all);
  const lines = wanted
    ? all.filter((line) => line.text.toLowerCase().includes(wanted)).map((line) => line.text)
    : visible.map(printLine);
  if (lines.length === 0) {
    return wanted
      ? `No line contains "${filter}" (${all.length} lines in the window).`
      : "The app exposes no readable content. Use the picture and x, y.";
  }
  const shown: string[] = [];
  let size = 0;
  for (const line of lines) {
    if (shown.length >= MAX_LINES || size + line.length > MAX_CHARS) break;
    shown.push(line);
    size += line.length + 1;
  }
  const hidden = all.length - visible.length;
  if (hidden > 0) {
    shown.push(`(${hidden} items inside closed menus are not shown. Use an item's name as target, or read with text to find one.)`);
  }
  if (state.truncated) shown.push("(This window is very large; only its beginning was read. The picture shows the rest.)");
  const rest = lines.length - shown.length + (hidden > 0 ? 1 : 0) + (state.truncated ? 1 : 0);
  if (rest > 0) shown.push(`… ${rest} more lines. Use read with text to find something in them.`);
  return shown.join("\n");
}

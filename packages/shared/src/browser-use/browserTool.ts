import { z } from "zod";

/** Agent 直接使用的浏览器工具名（node_repl 宿主的第二个工具）。 */
export const BROWSER_TOOL_SHORT_NAME = "browser";
export const BROWSER_TOOL_SERVER_NAME = "node_repl";
export const BROWSER_TOOL_NAME =
  `mcp__${BROWSER_TOOL_SERVER_NAME}__${BROWSER_TOOL_SHORT_NAME}` as const;

export const BROWSER_TOOL_ACTIONS = [
  "open",
  "read",
  "click",
  "hover",
  "type",
  "select",
  "press",
  "scroll",
  "wait",
  "screenshot",
  "resize",
  "back",
  "reload",
  "dialog",
  "close",
] as const;
export type BrowserToolAction = (typeof BROWSER_TOOL_ACTIONS)[number];

/** 会改变页面或提交内容的动作；外部网站上每次都要用户确认。 */
const ACTING_ACTIONS: ReadonlySet<string> = new Set([
  "click",
  "type",
  "select",
  "press",
  "dialog",
] satisfies BrowserToolAction[]);

export const browserToolInputSchema = z.object({
  action: z
    .enum(BROWSER_TOOL_ACTIONS)
    .describe(
      "open: go to url. read: look at the page again. click, hover, type, select, press: use the element in target. scroll: move the page. wait: until text appears. screenshot: a picture of the page. resize: change the window. dialog: answer an alert or confirm.",
    ),
  title: z
    .string()
    .min(1)
    .max(120)
    .optional()
    .describe(
      'Always give this. What this step does, in the user\'s language, short and plain, e.g. "Check the cart button". The user sees it.',
    ),
  url: z
    .string()
    .min(1)
    .max(4096)
    .optional()
    .describe(
      "For open: an address such as http://localhost:3000/cart, or the path of an HTML file in the project.",
    ),
  target: z
    .string()
    .min(1)
    .max(1000)
    .optional()
    .describe(
      'The element, as the page content shows it: button "Save". Its visible text or label also works, or css=.some-selector.',
    ),
  nth: z
    .number()
    .int()
    .min(1)
    .max(500)
    .optional()
    .describe("Which match to use when several elements match target; 1 is the first."),
  text: z
    .string()
    .max(20_000)
    .optional()
    .describe(
      "For type: the text, replacing what is there. For select: the option's visible text. For wait: the text to wait for. For dialog: the answer to a prompt.",
    ),
  submit: z.boolean().optional().describe("For type: press Enter afterwards."),
  key: z
    .string()
    .min(1)
    .max(60)
    .optional()
    .describe('For press: a key such as "Enter", "Escape" or "Control+a".'),
  direction: z
    .enum(["up", "down", "top", "bottom"])
    .optional()
    .describe("For scroll without a target; down when omitted."),
  size: z
    .enum(["mobile", "tablet", "desktop"])
    .optional()
    .describe("For resize: a common window size."),
  width: z
    .number()
    .int()
    .min(320)
    .max(3840)
    .optional()
    .describe("For resize: exact width in pixels, together with height."),
  height: z.number().int().min(320).max(2160).optional().describe("For resize: exact height."),
  full_page: z
    .boolean()
    .optional()
    .describe("For screenshot: the whole page instead of the visible part."),
  accept: z.boolean().optional().describe("For dialog: true is OK, false is Cancel."),
});
export type BrowserToolInput = z.infer<typeof browserToolInputSchema>;

/**
 * 部分模型会把没用到的可选字段写成 null 或空串；它们等于没写，不该让整次调用失败。
 * 权限判断和执行都走这里，避免两边对同一份输入得出不同结论。
 */
export function parseBrowserToolInput(raw: unknown): BrowserToolInput | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const fields = Object.entries(raw).filter(
    ([key, value]) => value !== null && (value !== "" || key === "text"),
  );
  const parsed = browserToolInputSchema.safeParse(Object.fromEntries(fields));
  return parsed.success ? parsed.data : null;
}

export function isActingBrowserToolCall(call: BrowserToolInput): boolean {
  return ACTING_ACTIONS.has(call.action);
}

export type BrowserToolLocation = { kind: "url"; url: string } | { kind: "file"; path: string };

const LOCAL_HOST_WITHOUT_SCHEME =
  /^(?:localhost|(?:[a-z0-9-]+\.)+localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1\])(?::\d{1,5})?(?:[/?#]|$)/iu;
const HOST_WITHOUT_SCHEME = /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d{1,5})?(?:[/?#]|$)/iu;
const HTML_FILE = /\.x?html?$/iu;

/**
 * 把模型给的地址解析成唯一位置。权限判断和真正导航必须共用这一份解析：
 * 两边各写一套时，`localhost:3000@evil.example` 之类的输入会被一边当本地、另一边当外站。
 */
export function parseBrowserToolLocation(raw: string): BrowserToolLocation | null {
  const value = raw.trim();
  if (!value) return null;
  if (/^https?:\/\//iu.test(value)) return toHttpLocation(value);
  if (/^file:\/\//iu.test(value)) {
    try {
      const path = decodeURIComponent(new URL(value).pathname);
      // file:///C:/a.html 的 pathname 以 / 开头，Windows 路径要去掉它。
      return { kind: "file", path: /^\/[a-z]:\//iu.test(path) ? path.slice(1) : path };
    } catch {
      return null;
    }
  }
  if (LOCAL_HOST_WITHOUT_SCHEME.test(value)) return toHttpLocation(`http://${value}`);
  if (/^:\d{1,5}(?:[/?#]|$)/u.test(value)) return toHttpLocation(`http://localhost${value}`);
  if (/^[a-z]:[\\/]/iu.test(value)) return { kind: "file", path: value };
  if (/^[a-z][a-z0-9+.-]*:/iu.test(value)) return null;
  // `index.html` 也长得像域名，必须先按文件处理。
  if (HTML_FILE.test(value) && !value.startsWith("//")) return { kind: "file", path: value };
  if (HOST_WITHOUT_SCHEME.test(value)) return toHttpLocation(`https://${value}`);
  return null;
}

function toHttpLocation(value: string): BrowserToolLocation | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    // 0.0.0.0 是监听地址，不是可访问地址；开发服务器常把它打印出来。
    if (url.hostname === "0.0.0.0") url.hostname = "localhost";
    return { kind: "url", url: url.href };
  } catch {
    return null;
  }
}

/** 本机页面：localhost、*.localhost、127.0.0.0/8、::1。 */
export function isLocalBrowserPageUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    return (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host === "[::1]" ||
      /^127(?:\.\d{1,3}){3}$/u.test(host)
    );
  } catch {
    return false;
  }
}

/** 词法判断路径是否落在工作目录内；真实路径（符号链接）由宿主在提供文件时再校验。 */
export function isPathInsideDirectory(path: string, directory: string): boolean {
  const windows = /^[a-z]:[\\/]/iu.test(directory);
  const split = (value: string): string[] | null => {
    const absolute = windows ? /^[a-z]:[\\/]/iu.test(value) : value.startsWith("/");
    const joined = absolute ? value : `${directory}/${value}`;
    const parts: string[] = [];
    for (const part of joined.split(windows ? /[\\/]+/u : /\/+/u)) {
      if (!part || part === ".") continue;
      if (part === "..") {
        if (parts.length === 0) return null;
        parts.pop();
      } else parts.push(windows ? part.toLowerCase() : part);
    }
    return parts;
  };
  const root = split(directory);
  const target = split(path);
  if (!root || !target || root.length === 0) return false;
  return target.length > root.length && root.every((part, index) => target[index] === part);
}

/**
 * 不需要用户确认的浏览器动作：用户自己的本机页面全部放行；外部网站由用户在打开时确认，
 * 之后只放行查看类动作。会改变页面的动作在外部网站或页面未知时一律确认。
 */
export function isFreeBrowserToolCall(input: {
  arguments: unknown;
  pageUrl?: string;
  workspacePath?: string;
}): boolean {
  const call = parseBrowserToolInput(input.arguments);
  // 参数无效的调用不会碰到浏览器，只会返回用法错误，不值得打断用户。
  if (!call) return true;
  if (call.action === "open") {
    const location = call.url ? parseBrowserToolLocation(call.url) : null;
    if (!location) return true;
    if (location.kind === "url") return isLocalBrowserPageUrl(location.url);
    return Boolean(
      input.workspacePath && isPathInsideDirectory(location.path, input.workspacePath),
    );
  }
  return !ACTING_ACTIONS.has(call.action) || isLocalBrowserPageUrl(input.pageUrl);
}

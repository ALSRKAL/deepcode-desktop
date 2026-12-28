import { z } from "zod";

/** Agent 直接操作桌面应用的工具名（node_repl 宿主提供，启用 Computer Use 时才有）。 */
export const COMPUTER_TOOL_SHORT_NAME = "computer";
export const COMPUTER_TOOL_SERVER_NAME = "node_repl";
export const COMPUTER_TOOL_NAME =
  `mcp__${COMPUTER_TOOL_SERVER_NAME}__${COMPUTER_TOOL_SHORT_NAME}` as const;

export const COMPUTER_TOOL_ACTIONS = [
  "apps",
  "open",
  "read",
  "screenshot",
  "click",
  "type",
  "press",
  "scroll",
  "drag",
  "wait",
] as const;
export type ComputerToolAction = (typeof COMPUTER_TOOL_ACTIONS)[number];

const MAX_COORDINATE = 20_000;
const coordinate = z.number().int().min(0).max(MAX_COORDINATE).optional();

export const computerToolInputSchema = z.object({
  action: z
    .enum(COMPUTER_TOOL_ACTIONS)
    .describe(
      "apps: list open apps. open: start an app or switch to it. read: look at its window again. screenshot: a picture of the window. click, type, press, scroll, drag: act in the window. wait: until text appears.",
    ),
  title: z
    .string()
    .min(1)
    .max(120)
    .optional()
    .describe(
      'Always give this. What this step does, in the user\'s language, short and plain, e.g. "Open the calculator". The user sees it.',
    ),
  app: z
    .string()
    .min(1)
    .max(120)
    .optional()
    .describe('The app\'s name, e.g. "Calculator". Needed for every action except apps.'),
  window: z
    .string()
    .min(1)
    .max(300)
    .optional()
    .describe("Part of the window's title, when the app has several windows."),
  target: z
    .string()
    .min(1)
    .max(500)
    .optional()
    .describe('The element: its number as shown, "[12]", or its visible text, "Save".'),
  nth: z
    .number()
    .int()
    .min(1)
    .max(200)
    .optional()
    .describe("Which match to use when several elements have that text; 1 is the first."),
  x: coordinate.describe("Pixel in the last screenshot, only when the element is not listed."),
  y: coordinate.describe("Pixel in the last screenshot, together with x."),
  text: z
    .string()
    .max(20_000)
    .optional()
    .describe(
      "For type: the text. For read: show only lines containing it. For wait: the text to wait for.",
    ),
  replace: z.boolean().optional().describe("For type: replace everything in the field."),
  submit: z.boolean().optional().describe("For type: press Enter afterwards."),
  key: z
    .string()
    .min(1)
    .max(60)
    .optional()
    .describe(
      'For press: a key or shortcut such as "Enter", "Escape" or "ctrl+s" ("cmd+s" on a Mac).',
    ),
  button: z.enum(["left", "right", "middle"]).optional().describe("For click; left when omitted."),
  clicks: z.number().int().min(1).max(3).optional().describe("For click: 2 is a double click."),
  direction: z
    .enum(["up", "down", "left", "right"])
    .optional()
    .describe("For scroll; down when omitted."),
  amount: z.number().int().min(1).max(50).optional().describe("For scroll: steps; 5 when omitted."),
  to: z.string().min(1).max(500).optional().describe("For drag: the element to drop on."),
  to_x: coordinate.describe("For drag: where to drop, pixel in the last screenshot."),
  to_y: coordinate.describe("For drag: together with to_x."),
});
export type ComputerToolInput = z.infer<typeof computerToolInputSchema>;

/**
 * 部分模型会把没用到的可选字段写成 null 或空串；它们等于没写。
 * 权限判断和执行共用这一份解析，否则两边可能对「操作哪个应用」得出不同结论。
 */
export function parseComputerToolInput(raw: unknown): ComputerToolInput | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const fields = Object.entries(raw).filter(([, value]) => value !== null && value !== "");
  const parsed = computerToolInputSchema.safeParse(Object.fromEntries(fields));
  return parsed.success ? parsed.data : null;
}

/** 授权范围用的应用名：忽略大小写和多余空白，其余保持模型给的写法。 */
export function normalizeComputerAppName(name: string): string {
  return name.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
}

/**
 * 这次调用操作哪个应用；只列应用、参数无效或漏写应用名时返回 undefined——
 * 这几种调用都碰不到任何应用，不需要询问用户。
 */
export function computerToolApp(raw: unknown): string | undefined {
  const call = parseComputerToolInput(raw);
  if (!call || call.action === "apps" || !call.app) return undefined;
  return normalizeComputerAppName(call.app) || undefined;
}

import { ADD_EXTENSION_TOOL_NAME } from "@zcode/shared";

interface AddExtensionSource {
  toolName?: string | null;
  kind?: string | null;
  input?: unknown;
}

export interface AddExtensionRequest {
  kind: "skill" | "mcp_server";
  name: string;
  /** 模型用用户的语言写的说明。 */
  reason?: string;
  source?: string;
  /** 将要保存的内容原文：技能正文、完整命令或服务地址。 */
  content: string;
  /** 用户之后要在设置里填写的变量名。 */
  neededValues: string[];
}

export function isAddExtensionCall(source: AddExtensionSource): boolean {
  return source.toolName === ADD_EXTENSION_TOOL_NAME || source.kind === ADD_EXTENSION_TOOL_NAME;
}

/** 读不全就返回 null：宁可显示通用确认窗，也不能让用户同意看不到的内容。 */
export function readAddExtensionRequest(source: AddExtensionSource): AddExtensionRequest | null {
  if (!isAddExtensionCall(source)) return null;
  const input =
    typeof source.input === "object" && source.input !== null
      ? (source.input as Record<string, unknown>)
      : {};
  const text = (key: string) => (typeof input[key] === "string" ? input[key].trim() : "");
  const list = (key: string) =>
    Array.isArray(input[key]) ? input[key].filter((item) => typeof item === "string") : [];
  const { kind } = input;
  const name = text("name");
  const content =
    kind === "skill"
      ? [text("description"), text("instructions")].filter(Boolean).join("\n\n")
      : text("url") || [text("command"), ...list("args").map(quoteArgument)].join(" ").trim();
  if ((kind !== "skill" && kind !== "mcp_server") || !name || !content) return null;
  const reason = text("reason");
  const sourceUrl = text("source");
  return {
    kind,
    name,
    content,
    neededValues: list("needs_values"),
    ...(reason ? { reason } : {}),
    ...(sourceUrl ? { source: sourceUrl } : {}),
  };
}

/** 带空格的参数要看得出边界，否则一个参数会被看成两个。 */
function quoteArgument(value: string): string {
  return /^[^\s"'\\]+$/u.test(value) ? value : JSON.stringify(value);
}

import { TURN_ON_TOOL_NAME, isSwitchableToolId, type SwitchableToolId } from "@zcode/shared";

interface TurnOnToolSource {
  toolName?: string | null;
  kind?: string | null;
  input?: unknown;
}

export interface TurnOnToolRequest {
  tool: SwitchableToolId;
  /** 模型用用户的语言写的一句话说明。 */
  reason?: string;
}

export function isTurnOnToolCall(source: TurnOnToolSource): boolean {
  return source.toolName === TURN_ON_TOOL_NAME || source.kind === TURN_ON_TOOL_NAME;
}

/** 未知的工具 id 返回 null：宁可显示通用确认窗，也不说错将要打开什么。 */
export function readTurnOnToolRequest(source: TurnOnToolSource): TurnOnToolRequest | null {
  if (!isTurnOnToolCall(source)) return null;
  const input =
    typeof source.input === "object" && source.input !== null
      ? (source.input as { tool?: unknown; reason?: unknown })
      : {};
  if (!isSwitchableToolId(input.tool)) return null;
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  return { tool: input.tool, ...(reason ? { reason } : {}) };
}

export function turnOnToolNameId(tool: SwitchableToolId): string {
  return `chat.turnOnTool.${tool}.name`;
}

// ============================================================
// TurnOnTool - ask the user to turn on a built-in tool they switched off
// ============================================================

import {
  TurnOnToolOutputJsonSchema,
  TurnOnToolOutputSchema,
  createTurnOnToolInputSchema,
  toToolJsonSchema,
  type SwitchedOffTool,
  type ToolSwitchPort,
  type ToolSwitchResult,
  type TurnOnToolOutput,
} from "@zcode/contracts";
import { TURN_ON_TOOL_NAME, type SwitchableToolId } from "@zcode/shared";
import type { ToolEntry, ToolHandler } from "../types.js";

const MAX_MODEL_BYTES = 8_000;
const TURN_ON_TIMEOUT_MS = 90_000;

function describe(tools: readonly SwitchedOffTool[]): string {
  return [
    "Ask the user to turn on a built-in tool of this app that is switched off, because the current request needs it.",
    "The app shows a card with your reason and two choices: turn it on, or not now. If the user accepts, the tool starts in this same conversation and you continue the task.",
    "",
    "Switched off right now:",
    ...tools.map((tool) => `- ${tool.id}: ${tool.whenToUse}`),
    "",
    "Use it:",
    "- At the moment the request really needs one of these tools: before you say something is impossible, answer from memory about something that may have changed, or ask the user to do the step by hand.",
    "- Call it directly. The card is the question; do not ask in text first.",
    "",
    "Do not use it:",
    "- When a tool you already have does the job just as well.",
    "- Just in case, or because the user only mentions or asks about the tool.",
    "- Again in this conversation after the user chose not now, unless the user asks for the tool.",
  ].join("\n");
}

function resultMessage(tool: SwitchableToolId, result: ToolSwitchResult): string {
  switch (result.status) {
    case "ready":
      return [
        `The user turned on ${tool}. It works in this conversation from your next step.`,
        ...(result.toolNames.length > 0 ? [`New tools: ${result.toolNames.join(", ")}.`] : []),
        ...(result.skillNames.length > 0
          ? [`Instructions, load the one you need with the Skill tool: ${result.skillNames.join(", ")}.`]
          : []),
        "Continue the user's task now.",
      ].join(" ");
    case "next_chat":
      return `The user turned on ${tool}, but it could not start in this conversation. Tell the user it will be available in a new chat, and do what you can without it.`;
    case "blocked":
      return `${tool} stays off because another setting on this computer keeps it off. Tell the user, and do what you can without it.`;
  }
}

/** 说明和可选项来自当前被关闭的工具，因此条目按会话创建，而不是静态的内置工具。 */
export function createTurnOnToolEntry(
  port: ToolSwitchPort,
  tools: readonly SwitchedOffTool[],
  onSwitched: () => void,
): ToolEntry {
  const inputSchema = createTurnOnToolInputSchema(tools.map((tool) => tool.id));
  const handler: ToolHandler = async (input, context) => {
    const { tool } = inputSchema.parse(input);
    const result = await port.turnOn(tool, {
      trace: {
        traceId: context.traceId,
        spanId: context.spanId,
        parentSpanId: context.parentSpanId,
        sessionId: context.sessionId,
        turnId: context.turnId,
      },
      ...(context.abortSignal ? { signal: context.abortSignal } : {}),
    });
    onSwitched();
    return {
      tool,
      status: result.status,
      message: resultMessage(tool, result),
    } satisfies TurnOnToolOutput;
  };
  return {
    capability: "Ask the user to turn on a built-in tool that is switched off",
    requiresUserInteraction: true,
    metadata: {
      name: TURN_ON_TOOL_NAME,
      description: describe(tools),
      // 模型必须一开始就看到它：藏进工具搜索后，模型只会回答“做不到”。
      alwaysLoad: true,
      readOnly: false,
      destructive: false,
      concurrentSafe: false,
      requiresUserInteraction: true,
      timeoutMs: TURN_ON_TIMEOUT_MS,
      maxOutputBytes: MAX_MODEL_BYTES,
      sideEffectScope: "userInteraction",
      riskLevel: "low",
      needsApproval: true,
    },
    handler,
    formatModelContent: (output) => (output as TurnOnToolOutput).message,
    inputSchema: toToolJsonSchema(inputSchema),
    outputSchema: TurnOnToolOutputJsonSchema,
    runtimeInputSchema: inputSchema,
    runtimeOutputSchema: TurnOnToolOutputSchema,
    permission: {
      permission: "userInteraction.turnOnTool",
      // 诊断用，不面向用户：确认卡自己渲染本地化文案。
      reason: "turnOnTool.confirmation: only the user can turn on a switched-off tool",
      riskLevel: "low",
      sideEffectScope: "userInteraction",
      needsApproval: true,
      patternSources: ["toolName"],
      alwaysAllowPatternSources: ["toolName"],
      denyPriority: "beforeAsk",
      // 打开本身已经保存在设置里；“总是允许”会让以后任何工具都能被静默打开。
      askOptions: { allowAlways: false },
    },
    resultBudget: {
      maxInlineBytes: MAX_MODEL_BYTES,
      maxModelBytes: MAX_MODEL_BYTES,
      strategy: "truncate",
      preview: { maxBytes: MAX_MODEL_BYTES, direction: "head" },
    },
    timeout: {
      defaultMs: TURN_ON_TIMEOUT_MS,
      maxMs: TURN_ON_TIMEOUT_MS,
      allowCallOverride: false,
    },
    cancellation: {
      supported: true,
      cleanup: "none",
      userVisibleMessage: "Turning the tool on was cancelled",
    },
    trace: {
      required: true,
      propagateToAdapters: false,
      recordInput: "summary",
      recordOutput: "summary",
    },
  };
}

// ============================================================
// TurnOnTool - the user turns on a switched-off built-in tool
// ============================================================

import type { SwitchableToolId } from "@zcode/shared";
import { z } from "zod";
import { toToolJsonSchema } from "./json-schema.js";

const MAX_TURN_ON_REASON_CHARS = 240;

/** 可选项只包含当前被关闭的工具，因此 schema 随会话生成。 */
export function createTurnOnToolInputSchema(ids: readonly SwitchableToolId[]) {
  return z
    .object({
      tool: z
        .enum(ids as [SwitchableToolId, ...SwitchableToolId[]])
        .describe("The switched-off tool the request needs."),
      reason: z
        .string()
        .trim()
        .min(1)
        .max(MAX_TURN_ON_REASON_CHARS)
        .describe(
          "One short sentence for the user, in the user's language: what you will do with it for this request. No tool ids or technical terms.",
        ),
    })
    .strict();
}

export const TurnOnToolOutputSchema = z
  .object({
    tool: z.string(),
    status: z.enum(["ready", "next_chat", "blocked"]),
    message: z.string(),
  })
  .strict();

export type TurnOnToolOutput = z.infer<typeof TurnOnToolOutputSchema>;

export const TurnOnToolOutputJsonSchema = toToolJsonSchema(TurnOnToolOutputSchema);

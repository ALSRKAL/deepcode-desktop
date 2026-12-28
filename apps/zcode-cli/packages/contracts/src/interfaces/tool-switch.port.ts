// ============================================================
// Tool Switch Port - built-in tools the user has switched off
// ============================================================

import type { SwitchableToolId } from "@zcode/shared";
import type { TraceContext } from "../tracing/tracer.js";

export interface SwitchedOffTool {
  id: SwitchableToolId;
  /** Shown to the model only. */
  whenToUse: string;
}

export type ToolSwitchResult =
  /** Saved and usable from the next model request of this conversation. */
  | { status: "ready"; toolNames: string[]; skillNames: string[] }
  /** Saved, but it could not start in this conversation. */
  | { status: "next_chat" }
  /** A stronger setting (environment, command line) keeps it off. */
  | { status: "blocked" };

export interface ToolSwitchPort {
  listOff(): readonly SwitchedOffTool[];
  turnOn(
    id: SwitchableToolId,
    options: { trace: TraceContext; signal?: AbortSignal },
  ): Promise<ToolSwitchResult>;
}

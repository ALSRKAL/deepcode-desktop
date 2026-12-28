// ============================================================
// Extension Port - save a skill or an MCP server for the user
// ============================================================

import type { TraceContext } from "../tracing/tracer.js";
import type { McpServerConfig } from "./mcp.port.js";

export interface ExtensionPort {
  /** Never replaces a skill that already has this name. */
  addSkill(
    skill: { name: string; description: string; instructions: string; source?: string },
    trace: TraceContext,
  ): Promise<"added" | "exists">;
  /** Never replaces a server that already has this name. */
  addMcpServer(
    name: string,
    config: McpServerConfig,
    trace: TraceContext,
  ): Promise<"added" | "exists">;
  /** Takes back a server this session has just added. */
  removeMcpServer(name: string, trace: TraceContext): Promise<void>;
}

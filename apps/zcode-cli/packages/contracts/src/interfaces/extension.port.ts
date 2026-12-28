// ============================================================
// Extension Port - save a skill or an MCP server for the user
// ============================================================

import type { TraceContext } from "../tracing/tracer.js";
import type { McpServerConfig } from "./mcp.port.js";

/** A tool server the makers of the app suggest. Never installed without the user. */
export interface RecommendedMcpServer {
  name: string;
  title: string;
  command?: string;
  args?: string[];
  url?: string;
  needsValues?: string[];
}

export interface ExtensionPort {
  /** Shown to the model so it can offer one that fits the task. */
  recommendedServers?(): readonly RecommendedMcpServer[];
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

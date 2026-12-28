import { TURN_ON_TOOL_NAME } from "@zcode/shared";
import type {
  McpServerConfig,
  McpServerStatus,
  ToolSwitchPort,
  TraceContext,
} from "@zcode/contracts";
import type { AgentRuntimeInternal } from "../internal.js";
import type { AgentRuntimeConfig } from "../types.js";
import { createTurnOnToolEntry } from "../../tool/handlers/turn-on-tool.js";
import { isToolNameDisallowed } from "../../tool/tool-visibility.js";

/** 只在确实有工具被关闭时存在；每次打开后按剩余的工具重建说明。 */
export function registerTurnOnTool(
  runtime: AgentRuntimeInternal,
  port: ToolSwitchPort | undefined,
): void {
  // 子 Agent 与工作流不能代替用户改设置。
  if (!port || runtime.config.taskType === "subagent_child") return;
  const { toolAllowlist, toolDisallowlist } = runtime.config;
  const permitted =
    (toolAllowlist === undefined || toolAllowlist.includes(TURN_ON_TOOL_NAME)) &&
    !isToolNameDisallowed(TURN_ON_TOOL_NAME, toolDisallowlist);
  const tools = permitted ? port.listOff() : [];
  runtime.registry.unregister(TURN_ON_TOOL_NAME);
  if (tools.length > 0) {
    runtime.registry.register(
      createTurnOnToolEntry(port, tools, () => registerTurnOnTool(runtime, port)),
    );
  }
  runtime.cachedTools = null;
}

export interface SessionToolUpdate {
  mcp: AgentRuntimeConfig["mcp"];
  runtimeFeatures: AgentRuntimeConfig["runtimeFeatures"];
  pluginReferenceCatalog: AgentRuntimeConfig["pluginReferenceCatalog"];
  /** 本次新增或配置有变化的 server。 */
  changedServers: Record<string, McpServerConfig>;
}

/**
 * 在进行中的会话里换上新的工具配置并连接变化的 server。返回新出现的工具名；
 * 任何一个 server 没连上时 connected 为 false，调用方不能告诉模型工具已可用。
 */
export async function applySessionTools(
  this: AgentRuntimeInternal,
  update: SessionToolUpdate,
  traceContext: TraceContext,
): Promise<{
  connected: boolean;
  toolNames: string[];
  failures: readonly McpServerStatus[];
}> {
  await this.initializeMcp(traceContext);
  // 注册表里还有只给界面用的工具；告诉模型的只能是它真正看得到的那些。
  const visibleNames = () => this.getTools().map((tool) => tool.name);
  const before = new Set(visibleNames());
  this.config = {
    ...this.config,
    mcp: update.mcp,
    runtimeFeatures: update.runtimeFeatures,
    pluginReferenceCatalog: update.pluginReferenceCatalog,
  };
  const servers = Object.entries(update.changedServers);
  if (servers.length === 0) return { connected: true, toolNames: [], failures: [] };
  const mcpPort = this.mcpPort;
  if (!mcpPort) return { connected: false, toolNames: [], failures: [] };
  const statuses = await Promise.all(
    servers.map(([name, config]) =>
      mcpPort.connectServer(name, config, {
        trace: traceContext,
        workingDirectory: this.workingDirectory,
        workspaceIdentity: this.config.workspaceIdentity?.toString(),
      }),
    ),
  );
  // 连接池的版本号是各连接计数之和，换掉一个连接后可能与旧值相同；清空它以强制重新列出工具。
  this.mcpToolListRevision = undefined;
  await this.refreshMcpToolsIfChanged(traceContext);
  this.invalidateToolCache();
  const failures = statuses.filter((status) => status.status !== "connected");
  return {
    connected: failures.length === 0,
    failures,
    toolNames: visibleNames().filter((name) => !before.has(name)),
  };
}

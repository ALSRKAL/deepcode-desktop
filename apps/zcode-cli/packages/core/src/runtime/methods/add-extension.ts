import { ADD_EXTENSION_TOOL_NAME } from "@zcode/shared";
import type { ExtensionPort, McpServerConfig } from "@zcode/contracts";
import type { AgentRuntimeInternal } from "../internal.js";
import { applySessionTools } from "./tool-switch.js";
import { createAddExtensionEntry } from "../../tool/handlers/add-extension.js";
import { isToolNameDisallowed } from "../../tool/tool-visibility.js";

export function registerAddExtension(
  runtime: AgentRuntimeInternal,
  port: ExtensionPort | undefined,
): void {
  // 子 Agent 与工作流不能代替用户安装东西。
  if (!port || runtime.config.taskType === "subagent_child") return;
  const { toolAllowlist, toolDisallowlist } = runtime.config;
  if (
    (toolAllowlist !== undefined && !toolAllowlist.includes(ADD_EXTENSION_TOOL_NAME)) ||
    isToolNameDisallowed(ADD_EXTENSION_TOOL_NAME, toolDisallowlist)
  )
    return;

  const withServers = (servers: Record<string, McpServerConfig>) => ({
    ...runtime.config.mcp,
    enabled: true,
    servers,
  });
  runtime.registry.register(
    createAddExtensionEntry(port, {
      connect: (name, config, trace) =>
        applySessionTools.call(
          runtime,
          {
            mcp: withServers({ ...runtime.config.mcp?.servers, [name]: config }),
            runtimeFeatures: runtime.config.runtimeFeatures,
            pluginReferenceCatalog: runtime.config.pluginReferenceCatalog,
            changedServers: { [name]: config },
          },
          trace,
        ),
      forget: (name) => {
        const { [name]: _removed, ...servers } = runtime.config.mcp?.servers ?? {};
        runtime.config = { ...runtime.config, mcp: withServers(servers) };
      },
    }),
  );
  runtime.cachedTools = null;
}

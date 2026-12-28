import type { ConfigResult } from "@zcode/adapters/config";
import { remotelyPausedTools } from "@zcode/adapters/remote-control";
import {
  ZCODE_OFFICIAL_PLUGIN_MARKETPLACE,
  traceContextToLogContext,
  type Logger,
  type McpServerConfig,
  type PermissionBrokerPort,
  type PermissionBrokerRequest,
  type PluginLoadOutcome,
  type SkillPort,
  type SkillRoot,
  type ToolSwitchPort,
} from "@zcode/contracts";
import { buildPluginReferenceCatalog, type AgentRuntime } from "@zcode/core";
import { ADD_EXTENSION_TOOL_NAME, TURN_ON_TOOL_NAME, type SwitchableToolId } from "@zcode/shared";
import { resolveZCodePlugins, setZCodePluginEnabled } from "../plugins.js";
import type { AppDependencies } from "./create-app-dependencies.js";
import { getPluginStorageRoot } from "./paths.js";
import { listSwitchedOffTools } from "./switchable-tools.js";
import type { ZCodeAppOptions } from "./types.js";

const NOT_NOW_CONTENT =
  "The user chose not to turn this tool on now. Nothing was changed. Continue the task without it if you can; otherwise say plainly what you could not do. Do not ask for it again in this conversation unless the user brings it up.";

const NOT_ADDED_CONTENT =
  "The user chose not to add this now. Nothing was saved. Continue the task without it as well as you can. If they may still want it, explain in simple steps how to add it themselves in Settings and give the exact text to copy. Do not offer it again in this conversation unless the user brings it up.";

export interface ToolSwitchServiceInput {
  browserAvailable: boolean;
  cliStorageRoot: string;
  configResult: ConfigResult;
  configuredMcpServers: Record<string, McpServerConfig>;
  getRuntime: () => AgentRuntime;
  logger: Logger;
  options: ZCodeAppOptions;
  pluginOutcome: PluginLoadOutcome;
  resolveSessionTools: AppDependencies["resolveSessionTools"];
  /** 与 skill adapter 共享同一个数组：追加后本会话立即能找到新技能。 */
  skillRoots: SkillRoot[];
  getSkillPort: () => SkillPort | undefined;
  workingDirectory: string;
}

function pluginIdOf(id: SwitchableToolId): string {
  return `${id}@${ZCODE_OFFICIAL_PLUGIN_MARKETPLACE}`;
}

/** 打开一个被关闭的内置工具：写入用户设置，再把它接入正在进行的会话。 */
export function createToolSwitchService(input: ToolSwitchServiceInput): ToolSwitchPort {
  let outcome = input.pluginOutcome;
  const pluginOptions = {
    env: input.options.env,
    logger: input.logger,
    officialPluginRoots: input.options.officialPluginRoots,
    pluginStorageRoot:
      input.options.pluginStorageRoot ?? getPluginStorageRoot(input.cliStorageRoot),
    projectConfigPath: input.options.projectConfigPath,
    skipUserConfig: input.options.skipUserConfig,
    userConfigPath: input.options.userConfigPath,
    workingDirectory: input.workingDirectory,
  };

  return {
    listOff: () => {
      // 站点暂停的工具不能请用户打开：打开了也不会工作。
      const paused = remotelyPausedTools(input.options.env);
      return listSwitchedOffTools({
        platform: input.options.platform ?? process.platform,
        isOff: (id) =>
          !paused.includes(id) &&
          (id !== "browser-use" || input.browserAvailable) &&
          // 卸载掉的插件不在列表里：那是用户明确不要，不再推荐。
          outcome.plugins.some((plugin) => plugin.id === pluginIdOf(id) && !plugin.enabled),
      });
    },

    async turnOn(id, { trace }) {
      // 每次按当前状态重新计算：会话期间用户可能又添加了 server。
      const servers = input.resolveSessionTools(outcome).mcp?.servers ?? {};
      const log = (event: string, context: Record<string, unknown>) =>
        input.logger.info("Built-in tool switched on from a conversation", {
          ...traceContextToLogContext(trace),
          event,
          module: "bootstrap.tool_switch",
          toolId: id,
          ...context,
        });
      const switchOn = async (scope: "user" | "workspace") => {
        await setZCodePluginEnabled({
          ...pluginOptions,
          enabled: true,
          plugin: pluginIdOf(id),
          scope,
        });
        // 不传旧的 configResult：必须重新读取配置，才能看到项目设置是否仍然关闭它。
        return resolveZCodePlugins(pluginOptions);
      };
      const isOn = (result: PluginLoadOutcome) =>
        result.plugins.some((plugin) => plugin.id === pluginIdOf(id) && plugin.enabled);
      let next = await switchOn("user");
      // 项目设置优先于用户设置；用户刚刚亲口同意，所以项目里的开关也要一起打开。
      if (!isOn(next)) next = await switchOn("workspace");
      const known = new Set(input.skillRoots.map((root) => root.path));
      outcome = next;
      if (!isOn(next)) {
        log("tool_switch.blocked", { status: "failed" });
        return { status: "blocked" };
      }

      const nextTools = input.resolveSessionTools(next);
      const nextServers = nextTools.mcp?.servers ?? {};
      const changedServers = Object.fromEntries(
        Object.entries(nextServers).filter(
          ([name, config]) => JSON.stringify(servers[name]) !== JSON.stringify(config),
        ),
      );
      input.skillRoots.push(...next.skillRoots.filter((root) => !known.has(root.path)));
      const applied = await input
        .getRuntime()
        .applySessionTools(
          {
            mcp: nextTools.mcp,
            runtimeFeatures: nextTools.runtimeFeatures,
            pluginReferenceCatalog: buildPluginReferenceCatalog(next.plugins),
            changedServers,
          },
          trace,
        )
        .catch((error: unknown) => {
          input.logger.warn("Switched-on tool could not start in this conversation", {
            ...traceContextToLogContext(trace),
            error: error instanceof Error ? error.message : String(error),
            event: "tool_switch.connect_failed",
            module: "bootstrap.tool_switch",
            status: "failed",
            toolId: id,
          });
          return { connected: false, toolNames: [] as string[], failures: [] };
        });
      Object.assign(input.configuredMcpServers, nextTools.configuredMcpServers);
      log("tool_switch.completed", {
        connected: applied.connected,
        newToolCount: applied.toolNames.length,
        status: applied.connected ? "completed" : "failed",
      });
      if (!applied.connected) return { status: "next_chat" };
      const skills = await input.getSkillPort()?.discoverSkills({
        workingDirectory: input.workingDirectory,
        trace,
      });
      return {
        status: "ready",
        toolNames: applied.toolNames,
        skillNames: (skills?.skills ?? [])
          .map((skill) => skill.qualifiedName ?? skill.name)
          .filter((name) => name.startsWith(`${id}:`)),
      };
    },
  };
}

/**
 * “暂时不要”不是让 Agent 停下，而是不用这个工具继续；默认的拒绝文案会让它直接停止。
 * 同一轮里再次请求同一个工具时不再打扰用户。
 */
export function withToolSwitchAnswers(broker: PermissionBrokerPort): PermissionBrokerPort {
  const declined = new Set<string>();
  return {
    async requestPermission(request, options) {
      const question = readQuestion(request);
      if (!question) return broker.requestPermission(request, options);
      const key = `${request.turnId ?? ""}:${question.subject}`;
      if (declined.has(key)) {
        return { decision: "deny", reason: question.notNow, resolvedAt: new Date() };
      }
      const result = await broker.requestPermission(request, options);
      if (result.decision !== "deny") return result;
      declined.add(key);
      // 用户写了自己的意见时保留原话。
      return result.preserveReasonFormatting ? result : { ...result, reason: question.notNow };
    },
  };
}

function readQuestion(
  request: PermissionBrokerRequest,
): { subject: string; notNow: string } | undefined {
  const input = (request.input ?? {}) as { tool?: unknown; kind?: unknown; name?: unknown };
  if (request.toolName === TURN_ON_TOOL_NAME) {
    return { subject: String(input.tool), notNow: NOT_NOW_CONTENT };
  }
  if (request.toolName === ADD_EXTENSION_TOOL_NAME) {
    return { subject: `${String(input.kind)}:${String(input.name)}`, notNow: NOT_ADDED_CONTENT };
  }
  return undefined;
}

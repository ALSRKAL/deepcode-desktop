import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  ZCODE_OFFICIAL_PLUGIN_MARKETPLACE,
  type PluginConfig,
  type RecommendedMcpServer,
} from "@zcode/contracts";
import {
  MANAGED_CONTENT_DIR,
  NO_REMOTE_CONTROL,
  REMOTE_CONTROL_FILE,
  isSwitchableToolId,
  parseRemoteControl,
  type RemoteControl,
  type SwitchableToolId,
} from "@zcode/shared";

type Env = Record<string, string | undefined>;

const MAX_RECOMMENDED_SERVERS = 20;
const SERVER_NAME = /^[a-z0-9][a-z0-9_-]{0,62}$/;

function dataRoot(env: Env): string {
  return env.ZCODE_DATA_BASE_DIR?.trim() || homedir();
}

/** 桌面 main 写入的最近一次远程控制；CLI 或远程主机上没有这个文件，等于没有限制。 */
export function readRemoteControl(env: Env = process.env): RemoteControl {
  try {
    const path = join(dataRoot(env), ...REMOTE_CONTROL_FILE);
    return parseRemoteControl(JSON.parse(readFileSync(path, "utf8"))) ?? NO_REMOTE_CONTROL;
  } catch {
    return NO_REMOTE_CONTROL;
  }
}

export function remotelyPausedTools(env?: Env): SwitchableToolId[] {
  return readRemoteControl(env).disabled.filter(isSwitchableToolId);
}

/** 只改本次加载用的副本：恢复之后，用户自己的开关必须原样生效。 */
export function withRemotePauses(config: PluginConfig, env?: Env): PluginConfig {
  const paused = remotelyPausedTools(env);
  if (paused.length === 0) return config;
  return {
    ...config,
    enabledPlugins: {
      ...config.enabledPlugins,
      ...Object.fromEntries(paused.map((id) => [`${id}@${ZCODE_OFFICIAL_PLUGIN_MARKETPLACE}`, false])),
    },
  };
}

/** 与 main 写入的位置一致：用户换过数据目录时跟着走。 */
export function managedSkillsRoot(homeDirectory?: string): string {
  return join(homeDirectory ?? dataRoot(process.env), ...MANAGED_CONTENT_DIR, "skills");
}

/** 站点发布并已验签的 MCP server 建议（ManagedContentSyncService 写入）。从不自动安装。 */
export function readRecommendedServers(env: Env = process.env): RecommendedMcpServer[] {
  try {
    const path = join(dataRoot(env), ...MANAGED_CONTENT_DIR, "manifest.json");
    const { mcpPresets } = JSON.parse(readFileSync(path, "utf8")) as { mcpPresets?: unknown };
    if (!Array.isArray(mcpPresets)) return [];
    return mcpPresets.flatMap(toRecommendedServer).slice(0, MAX_RECOMMENDED_SERVERS);
  } catch {
    return [];
  }
}

function toRecommendedServer(value: unknown): RecommendedMcpServer[] {
  const preset = value as {
    id?: unknown;
    name?: unknown;
    config?: { command?: unknown; args?: unknown; url?: unknown; env?: unknown };
  } | null;
  const config = preset?.config;
  if (!config || typeof preset?.id !== "string" || !SERVER_NAME.test(preset.id)) return [];
  const command = typeof config.command === "string" ? config.command : undefined;
  const url = typeof config.url === "string" ? config.url : undefined;
  if (!command && !url) return [];
  const names = (Array.isArray(config.env) ? config.env : [])
    .map((item) => (item as { name?: unknown } | null)?.name)
    .filter((name): name is string => typeof name === "string");
  return [
    {
      name: preset.id,
      title: typeof preset.name === "string" ? preset.name : preset.id,
      ...(command ? { command } : { url }),
      ...(command && Array.isArray(config.args) ? { args: config.args.map(String) } : {}),
      ...(names.length > 0 ? { needsValues: names } : {}),
    },
  ];
}

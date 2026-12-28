import { readFile } from "node:fs/promises";
import type { McpServerConfig, McpServerStatus } from "@zcode/contracts";
import type { McpServerRecord } from "./adapter-types.js";
import { createStatus, type McpRegistryHost } from "./connection-registry.js";
import { normalizeMcpToolDescriptor } from "./descriptor.js";

export interface McpOnDemandHost extends McpRegistryHost {
  startServer(name: string, config: McpServerConfig): Promise<McpServerStatus>;
}

/**
 * 文档类内置插件每个会话要占四个进程、约 1 GB 内存，而多数会话根本不碰文档。
 * 工具清单随插件构建产出，登记它即可让模型看到工具；进程推迟到第一次使用。
 * 清单读不出来时返回 undefined，由调用方照常启动。
 */
export async function createOnDemandRecord(
  name: string,
  config: McpServerConfig,
): Promise<McpServerRecord | undefined> {
  if (config.type !== "stdio" || !config.onDemandToolsFile || config.enabled === false) {
    return undefined;
  }
  try {
    const listed: unknown = JSON.parse(await readFile(config.onDemandToolsFile, "utf8"));
    if (!Array.isArray(listed) || listed.length === 0) return undefined;
    const tools = listed.map((tool) =>
      normalizeMcpToolDescriptor(name, tool, config.timeoutMs, config.alwaysLoad),
    );
    return {
      config,
      onDemand: true,
      status: createStatus(config, "connected", { toolCount: tools.length }),
      tools,
    };
  } catch {
    return undefined;
  }
}

/** 启动按需 server；并发的首次调用共用同一次启动，失败后下次使用仍可重试。 */
export function startOnDemandServer(
  host: McpOnDemandHost,
  name: string,
  record: McpServerRecord,
): Promise<McpServerStatus> {
  if (record.connecting) return record.connecting;
  const starting = host.startServer(name, record.config).then((status) => {
    if (status.status === "connected") return status;
    if (host.records.get(name)?.status.status === "failed") {
      host.records.set(name, { ...record, connecting: undefined });
    }
    throw new Error(status.error ?? `MCP server ${name} could not be started`);
  });
  // 等待者可能先超时离开；失败由仍在等待的调用方报告，不能变成未处理的 rejection。
  starting.catch(() => undefined);
  record.connecting = starting;
  return starting;
}

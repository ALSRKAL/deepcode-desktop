import type { McpConnectionSnapshot, McpPort } from "@zcode/contracts";
import { COMPUTER_TOOL_NAME } from "@zcode/shared/computer-tool";
import { toMcpToolName } from "../mcp/name.js";
import { SUBAGENT_COMPUTER_USE_UNAVAILABLE_MESSAGE } from "./computer-use-policy.js";

interface BorrowedSubagentMcpAccess {
  port: McpPort;
  snapshot: McpConnectionSnapshot;
}

/**
 * session 只等 MCP 15 秒。慢机器上 node_repl（浏览器工具）常在启动快照之后才连上：主 agent 会在下一次
 * 请求前刷新工具表，subagent 过去却一直用启动快照，于是整个会话的 subagent 都没有这些工具。
 */
export async function currentMcpSnapshot(
  port: McpPort,
  startup: Promise<McpConnectionSnapshot> | undefined,
): Promise<McpConnectionSnapshot | undefined> {
  const snapshot = await startup;
  if (!snapshot || !port.toolListRevision) return snapshot;
  try {
    const [statuses, tools] = await Promise.all([port.status(), port.listTools()]);
    return { ...snapshot, statuses, tools };
  } catch {
    return snapshot;
  }
}

export function createBorrowedSubagentMcpAccess(
  parentPort: McpPort,
  parentStartupSnapshot: McpConnectionSnapshot,
  scopedServerNames?: readonly string[],
  deniedServerNames?: ReadonlySet<string>,
): BorrowedSubagentMcpAccess {
  const scope = scopedServerNames === undefined ? undefined : new Set(scopedServerNames);
  const isDenied = (serverName: string): boolean => deniedServerNames?.has(serverName) === true;
  const isInScope = (serverName: string): boolean =>
    (scope === undefined || scope.has(serverName)) && !isDenied(serverName);
  const statuses = Object.fromEntries(
    Object.entries(parentStartupSnapshot.statuses).filter(([serverName]) => isInScope(serverName)),
  );
  const connectedServerNames = new Set(
    Object.entries(statuses)
      .filter(([, status]) => status.status === "connected")
      .map(([serverName]) => serverName),
  );
  const snapshot: McpConnectionSnapshot = {
    statuses,
    tools: parentStartupSnapshot.tools.filter(
      (descriptor) =>
        isInScope(descriptor.serverName) &&
        connectedServerNames.has(descriptor.serverName) &&
        // 桌面只有一个，宿主也会拒绝 subagent 的调用；不展示用不了的工具。
        toMcpToolName(descriptor) !== COMPUTER_TOOL_NAME,
    ),
  };
  const rejectLifecycleMutation = (): never => {
    // child 借用 parent adapter，不拥有 MCP 连接生命周期。
    throw new Error("Subagent MCP port cannot mutate parent connection lifecycle");
  };

  return {
    snapshot,
    port: {
      async callTool(request, options) {
        if (isDenied(request.serverName)) {
          throw new Error(SUBAGENT_COMPUTER_USE_UNAVAILABLE_MESSAGE);
        }
        if (!connectedServerNames.has(request.serverName)) {
          throw new Error(`Subagent MCP server is outside visible scope: ${request.serverName}`);
        }
        return parentPort.callTool(request, options);
      },
      async close() {
        // child 结束时不向 parent adapter 传播 close。
      },
      async connectConfiguredServers() {
        return rejectLifecycleMutation();
      },
      async connectServer() {
        return rejectLifecycleMutation();
      },
      async disconnectServer() {
        return rejectLifecycleMutation();
      },
      async listTools() {
        return [...snapshot.tools];
      },
      async status() {
        return { ...snapshot.statuses };
      },
    },
  };
}

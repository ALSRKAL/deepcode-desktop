// subagent 借用主 agent 的 MCP 连接：晚连上的 server 也要能用，桌面控制则始终不给。
import assert from "node:assert/strict";
import test from "node:test";
import type { McpConnectionSnapshot, McpPort, McpToolDescriptor } from "@zcode/contracts";
import {
  createBorrowedSubagentMcpAccess,
  currentMcpSnapshot,
} from "../src/subagent/borrowed-mcp-port.js";

const tool = (toolName: string) =>
  ({
    name: `mcp__node_repl__${toolName}`,
    serverName: "node_repl",
    toolName,
    description: "",
    inputSchema: { type: "object" },
  }) as unknown as McpToolDescriptor;
const atStartup = { statuses: {}, tools: [] } as McpConnectionSnapshot;
const port = (overrides: object = {}) =>
  ({
    status: async () => ({ node_repl: { status: "connected" } }),
    listTools: async () => [tool("browser"), tool("computer")],
    toolListRevision: () => 2,
    ...overrides,
  }) as unknown as McpPort;

test("a subagent gets tools that connected after the startup snapshot, but not the desktop", async () => {
  const current = await currentMcpSnapshot(port(), Promise.resolve(atStartup));
  assert.ok(current);
  const { snapshot } = createBorrowedSubagentMcpAccess(port(), current);
  assert.deepEqual(
    snapshot.tools.map((item) => item.toolName),
    ["browser"],
  );
});

test("the startup snapshot stays in use when there is nothing newer", async () => {
  const failing = port({ listTools: async () => Promise.reject(new Error("closed")) });
  assert.equal(await currentMcpSnapshot(failing, Promise.resolve(atStartup)), atStartup);
  const still = port({ toolListRevision: undefined });
  assert.equal(await currentMcpSnapshot(still, Promise.resolve(atStartup)), atStartup);
  assert.equal(await currentMcpSnapshot(port(), undefined), undefined);
});

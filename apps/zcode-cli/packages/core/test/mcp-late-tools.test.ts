// 会话只等 MCP 15 秒。之后才连上的 server（慢机器上的浏览器工具）必须在下一次模型请求前出现。
import assert from "node:assert/strict";
import test from "node:test";
import type { McpToolDescriptor } from "@zcode/contracts";
import { createToolRegistry } from "../src/tool/registry.js";
import {
  initializeMcp,
  refreshMcpToolsIfChanged,
  startMcpStartup,
} from "../src/runtime/methods/mcp.js";

const BROWSER = {
  name: "mcp__node_repl__browser",
  serverName: "node_repl",
  toolName: "browser",
  description: "",
  inputSchema: { type: "object" },
} as unknown as McpToolDescriptor;
const trace = {} as Parameters<typeof initializeMcp>[0];

function session(connectedAtStart: boolean) {
  const state = { tools: connectedAtStart ? [BROWSER] : [], revision: 0, lists: 0 };
  const runtime = {
    config: { mcp: { enabled: true, servers: { node_repl: {} } } },
    mcpInitialized: false,
    mcpToolsRegistered: false,
    registry: createToolRegistry(),
    invalidateToolCache: () => undefined,
    trackResidencyBlockingWork: (work: Promise<unknown>) => work,
    mcpPort: {
      connectConfiguredServers: async () => {
        if (connectedAtStart) state.revision += 1;
        return { statuses: {}, tools: [...state.tools] };
      },
      listTools: async () => {
        state.lists += 1;
        return [...state.tools];
      },
      toolListRevision: () => state.revision,
    },
    startMcpStartup,
  };
  const step = async () => {
    await initializeMcp.call(runtime as never, trace);
    await refreshMcpToolsIfChanged.call(runtime as never, trace);
  };
  const connect = () => {
    state.tools = [BROWSER];
    state.revision += 1;
  };
  const hasBrowser = () => runtime.registry.get(BROWSER.name) !== undefined;
  return { runtime, state, step, connect, hasBrowser };
}

test("a server that connects between the startup snapshot and the first request is used", async () => {
  const { runtime, step, connect, hasBrowser } = session(false);
  await startMcpStartup.call(runtime as never, trace);
  connect();
  await step();
  assert.equal(hasBrowser(), true);
});

test("a server that connects while the turn is running is used from the next request", async () => {
  const { step, connect, hasBrowser } = session(false);
  await step();
  assert.equal(hasBrowser(), false);
  connect();
  await step();
  assert.equal(hasBrowser(), true);
});

test("a server that is ready in time is listed again only once", async () => {
  const { state, step, hasBrowser } = session(true);
  for (let request = 0; request < 3; request += 1) await step();
  assert.equal(hasBrowser(), true);
  assert.equal(state.lists, 1);
});

// 慢机器上 server 可能在 session 停止等待之后才连上；连接池必须让 session 发现这一变化，
// 否则整个会话都没有它的工具（浏览器工具就是这样丢失的）。
import assert from "node:assert/strict";
import test from "node:test";
import type { McpServerConfig } from "@zcode/contracts";
import { createMcpAdapter } from "../src/mcp/index.js";
import { createMcpConnectionPool } from "../src/mcp/pool.js";

/** 最小的 stdio MCP server：推迟回应 initialize，模拟启动缓慢的进程。 */
const SLOW_SERVER = `
const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\\n");
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (method === "initialize") setTimeout(() => reply(id, {
    protocolVersion: params.protocolVersion,
    capabilities: { tools: {} },
    serverInfo: { name: "slow", version: "1" },
  }), 1200);
  else if (method === "tools/list") reply(id, { tools: [{ name: "open", inputSchema: { type: "object" } }] });
});`;

test("a server that connects after the session stopped waiting is noticed", async () => {
  const pool = createMcpConnectionPool({
    createAdapter: () => createMcpAdapter({}),
    idleGraceMs: 0,
  });
  try {
    const session = pool.acquireLease({ sessionId: "slow-computer" });
    const before = session.toolListRevision?.();
    const config: McpServerConfig = {
      type: "stdio",
      command: process.execPath,
      args: ["-e", SLOW_SERVER],
      protocolVersion: "2025-06-18",
    };
    const snapshot = await session.connectConfiguredServers(
      { slow: config },
      { oauthAuthorizationTimeoutMs: 100 },
    );
    assert.deepEqual(snapshot.tools, []);
    assert.equal(session.toolListRevision?.(), before);

    const deadline = Date.now() + 20_000;
    while (session.toolListRevision?.() === before && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.notEqual(session.toolListRevision?.(), before);
    assert.deepEqual(
      (await session.listTools()).map((tool) => tool.toolName),
      ["open"],
    );
  } finally {
    await pool.close();
  }
});

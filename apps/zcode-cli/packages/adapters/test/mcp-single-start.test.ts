// 每次启动 node_repl 都要加载整个 CLI；协议版本已知的 server 只能启动一次。
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { McpServerConfig } from "@zcode/contracts";
import { createMcpAdapter } from "../src/mcp/index.js";

const MODERN = "2026-07-28";

/** 每启动一次就写一行，新旧两种握手都回应。 */
const SERVER = `
require("node:fs").appendFileSync(process.env.STARTS, "start\\n");
const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\\n");
const about = { capabilities: { tools: {} }, serverInfo: { name: "counted", version: "1" } };
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (method === "server/discover") reply(id, {
    resultType: "complete", supportedVersions: ["${MODERN}"], capabilities: about.capabilities, ttlMs: 0, cacheScope: "private",
    _meta: { "io.modelcontextprotocol/serverInfo": about.serverInfo },
  });
  else if (method === "initialize") reply(id, { protocolVersion: params.protocolVersion, ...about });
  else if (method === "tools/list") reply(id, {
    resultType: "complete", ttlMs: 0, cacheScope: "private", tools: [{ name: "open", inputSchema: { type: "object" } }],
  });
});`;

for (const protocolVersion of [MODERN, "legacy"] as const) {
  test(`a server with a known protocol (${protocolVersion}) is started once`, async () => {
    const directory = await mkdtemp(join(tmpdir(), "mcp-single-start-"));
    const starts = join(directory, "starts.txt");
    const adapter = createMcpAdapter({});
    try {
      const config = {
        type: "stdio",
        command: process.execPath,
        args: ["-e", SERVER],
        env: { STARTS: starts },
        protocolVersion,
      } as McpServerConfig;
      const { statuses, tools } = await adapter.connectConfiguredServers({ counted: config });
      assert.equal(statuses.counted?.status, "connected", statuses.counted?.error);
      assert.equal(tools.length, 1);
      assert.equal(await readFile(starts, "utf8"), "start\n");
    } finally {
      await adapter.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
}

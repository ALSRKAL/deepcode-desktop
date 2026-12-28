// 按需 server：工具随会话可见，但进程到第一次使用才启动；并发的首次使用只启动一次。
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { McpStdioServerConfig } from "@zcode/contracts";
import { createMcpAdapter } from "../src/mcp/index.js";
import { createMcpConnectionPool } from "../src/mcp/pool.js";

const TOOLS = [{ name: "read", description: "Reads", inputSchema: { type: "object" } }];

/** 每次启动都留下一个 started-<pid> 文件，测试据此数进程；存在 broken 文件时启动失败。 */
const SERVER = `
const fs = require("node:fs");
if (fs.existsSync("broken")) process.exit(3);
fs.writeFileSync("started-" + process.pid, "");
const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\\n");
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (method === "initialize") reply(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "docs", version: "1" } });
  else if (method === "tools/list") reply(id, { tools: ${JSON.stringify(TOOLS)} });
  else if (method === "tools/call") reply(id, { content: [{ type: "text", text: "ok " + process.pid }] });
});`;

async function withSession(
  run: (input: {
    config: McpStdioServerConfig;
    directory: string;
    session: ReturnType<ReturnType<typeof createMcpConnectionPool>["acquireLease"]>;
    starts: () => Promise<number>;
  }) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "mcp-on-demand-"));
  const pool = createMcpConnectionPool({ createAdapter: () => createMcpAdapter({}), idleGraceMs: 0 });
  try {
    await writeFile(join(directory, "tools.json"), JSON.stringify(TOOLS));
    await run({
      directory,
      session: pool.acquireLease({ sessionId: "s" }),
      starts: async () =>
        (await readdir(directory)).filter((name) => name.startsWith("started-")).length,
      config: {
        type: "stdio",
        command: process.execPath,
        args: ["-e", SERVER],
        cwd: directory,
        protocolVersion: "legacy",
        onDemandToolsFile: join(directory, "tools.json"),
      },
    });
  } finally {
    await pool.close();
    await rm(directory, { recursive: true, force: true });
  }
}

test("the tools are there at once and the process starts with the first use only", async () => {
  await withSession(async ({ config, session, starts }) => {
    const snapshot = await session.connectConfiguredServers({ docs: config });
    assert.deepEqual(snapshot.tools.map((tool) => tool.name), ["mcp__docs__read"]);
    assert.equal(snapshot.statuses.docs?.status, "connected");
    assert.equal(await session.pingServer?.("docs"), true);
    assert.equal(await starts(), 0);

    const call = () => session.callTool({ serverName: "docs", toolName: "read", arguments: {} });
    await Promise.all([call(), call(), call()]);
    await call();
    assert.equal(await starts(), 1);
    assert.deepEqual((await session.listTools()).map((tool) => tool.name), ["mcp__docs__read"]);
  });
});

test("a panel can start it before it asks for the connection", async () => {
  await withSession(async ({ config, session, starts }) => {
    await session.connectConfiguredServers({ docs: config });
    assert.equal(session.appConnectionSnapshot?.("docs"), null);
    await session.ensureServerStarted?.("docs");
    assert.ok(session.appConnectionSnapshot?.("docs"));
    assert.equal(await starts(), 1);
  });
});

test("a failed start is reported and tried again at the next use", async () => {
  await withSession(async ({ config, directory, session, starts }) => {
    await session.connectConfiguredServers({ docs: config });
    await writeFile(join(directory, "broken"), "");
    const call = () => session.callTool({ serverName: "docs", toolName: "read", arguments: {} });
    await assert.rejects(call());
    assert.equal((await session.listTools()).length, 1);
    await rm(join(directory, "broken"));
    assert.equal((await call()).isError ?? false, false);
    assert.equal(await starts(), 1);
  });
});

test("without a readable tool list the server starts with the session as before", async () => {
  await withSession(async ({ config, session, starts }) => {
    const missing = { ...config, onDemandToolsFile: `${config.onDemandToolsFile}.missing` };
    const snapshot = await session.connectConfiguredServers({ docs: missing });
    assert.equal(snapshot.tools.length, 1);
    assert.equal(await starts(), 1);
  });
});

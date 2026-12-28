// 电脑控制开启后，三个桌面系统都必须真正启动引擎；macOS 过去等待一个从未出现的 socket。
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { resolveBuiltInNodeReplMcpServers } from "../src/app/built-in-node-repl.js";
import {
  OFFICIAL_BROWSER_USE_PLUGIN_ID,
  OFFICIAL_CUA_PLUGIN_ID,
  OFFICIAL_NODE_REPL_HOST_PLUGIN_ID,
} from "../src/app/official-plugin-definitions.js";

const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
const socket = process.env.ZCODE_CUA_DRIVER_SOCKET;
afterEach(() => {
  Object.defineProperty(process, "platform", platform);
  if (socket === undefined) delete process.env.ZCODE_CUA_DRIVER_SOCKET;
  else process.env.ZCODE_CUA_DRIVER_SOCKET = socket;
});

function nodeReplEnv(name: string, computerUse: boolean): Record<string, string> {
  Object.defineProperty(process, "platform", { ...platform, value: name });
  const plugin = (id: string, enabled: boolean) => ({ id, enabled, rootPath: `/plugins/${id}` });
  const servers = resolveBuiltInNodeReplMcpServers({
    pluginOutcome: {
      plugins: [
        plugin(OFFICIAL_BROWSER_USE_PLUGIN_ID, true),
        plugin(OFFICIAL_CUA_PLUGIN_ID, computerUse),
        plugin(OFFICIAL_NODE_REPL_HOST_PLUGIN_ID, true),
      ],
    } as never,
    workingDirectory: "/project",
  });
  const server = servers.node_repl;
  assert.ok(server?.type === "stdio");
  return server.env ?? {};
}

for (const name of ["darwin", "linux", "win32"]) {
  test(`computer use starts its engine on ${name}, and only when it is switched on`, () => {
    delete process.env.ZCODE_CUA_DRIVER_SOCKET;
    assert.equal(nodeReplEnv(name, true).ZCODE_CUA_DRIVER_EMBEDDED, "1");
    assert.equal(nodeReplEnv(name, false).ZCODE_CUA_DRIVER_EMBEDDED, undefined);
  });
}

test("an engine provided by the app is preferred on macOS", () => {
  process.env.ZCODE_CUA_DRIVER_SOCKET = "/tmp/engine.sock";
  const env = nodeReplEnv("darwin", true);
  assert.equal(env.ZCODE_CUA_DRIVER_SOCKET, "/tmp/engine.sock");
  assert.equal(env.ZCODE_CUA_DRIVER_EMBEDDED, undefined);
});

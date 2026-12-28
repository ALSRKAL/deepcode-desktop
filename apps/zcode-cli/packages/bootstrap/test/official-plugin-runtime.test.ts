// 官方插件的 MCP 入口必须指向真实存在的文件，否则工具在每个会话里都悄悄缺席。
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { writeOfficialPluginRuntimeManifest } from "../src/app/official-plugin-runtime.js";

function serverPathAfterRewrite(
  name: string,
  entry: string,
  declared: (root: string) => string,
): { path: string; root: string } {
  const root = mkdtempSync(join(tmpdir(), "official-plugin-"));
  try {
    const manifest = join(root, ".zcodium-plugin", "plugin.json");
    for (const file of [manifest, join(root, entry)]) mkdirSync(dirname(file), { recursive: true });
    writeFileSync(join(root, entry), "");
    const server = { type: "stdio", command: "node", args: [declared(root)] };
    writeFileSync(manifest, JSON.stringify({ name, mcpServers: { [name]: server } }));
    writeOfficialPluginRuntimeManifest({ pluginName: name, rootPath: root });
    const written = JSON.parse(readFileSync(manifest, "utf8"));
    return { path: written.mcpServers[name].args.at(-1), root };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("the declared server file is the one that is started", () => {
  const office = serverPathAfterRewrite("pdf", "dist/server.mjs", () => "${ZCODE_PLUGIN_ROOT}/dist/server.mjs");
  assert.equal(office.path, join(office.root, "dist", "server.mjs"));
  const other = serverPathAfterRewrite("ios", "dist/mcp/server.js", () => "${ZCODE_PLUGIN_ROOT}/dist/mcp/server.js");
  assert.equal(other.path, join(other.root, "dist", "mcp", "server.js"));
});

test("a wrong path saved by an older version is repaired", () => {
  const { path, root } = serverPathAfterRewrite("pdf", "dist/server.mjs", (dir) =>
    join(dir, "dist", "mcp", "server.js"),
  );
  assert.equal(path, join(root, "dist", "server.mjs"));
});

test("a file outside the plugin is never started", () => {
  const { path, root } = serverPathAfterRewrite("pdf", "dist/server.mjs", () => "/etc/hostname");
  assert.equal(path, join(root, "dist", "server.mjs"));
});

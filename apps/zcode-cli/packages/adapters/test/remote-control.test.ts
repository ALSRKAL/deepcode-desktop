// 站点对应用的远程控制：Agent 读到什么、坏数据怎么办、用户自己的设置是否保持原样。
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { createNodeContextSourceAdapter } from "../src/context/index.js";
import {
  readRecommendedServers,
  readRemoteControl,
  remotelyPausedTools,
  withRemotePauses,
} from "../src/remote-control/index.js";
import { resolveDefaultSkillRoots } from "../src/skills/roots.js";

async function withData(
  files: Record<string, unknown>,
  run: (env: Record<string, string>, base: string) => Promise<void> | void,
) {
  const base = await mkdtemp(join(tmpdir(), "remote-control-"));
  try {
    for (const [name, value] of Object.entries(files)) {
      const path = join(base, ".deepcode", name);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, typeof value === "string" ? value : JSON.stringify(value));
    }
    await run({ ZCODE_DATA_BASE_DIR: base }, base);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
}

test("a bad or missing file changes nothing; one bad field does not drop the others", async () => {
  await withData({}, (env) => assert.deepEqual(readRemoteControl(env).disabled, []));
  await withData({ "live/control.json": "<html>" }, (env) =>
    assert.deepEqual(remotelyPausedTools(env), []),
  );
  await withData(
    { "live/control.json": { disabled: ["pdf", 7, "unknown", "voice-input"], notices: "x", agentNote: 5 } },
    (env) => {
      assert.deepEqual(remotelyPausedTools(env), ["pdf"]);
      assert.equal(readRemoteControl(env).agentNote, "");
    },
  );
});

test("a paused tool is off for this load only; the user's own switches stay as they are", async () => {
  await withData({ "live/control.json": { disabled: ["browser-use"] } }, (env) => {
    const mine = { enabledPlugins: { "browser-use@zcode-plugins-official": true, "x@y": true } } as never;
    const loaded = withRemotePauses(mine, env);
    assert.deepEqual(loaded.enabledPlugins, { "browser-use@zcode-plugins-official": false, "x@y": true });
    assert.equal((mine as { enabledPlugins: Record<string, boolean> }).enabledPlugins["browser-use@zcode-plugins-official"], true);
  });
});

test("the owner's text comes before the user's instructions and never names itself as theirs", async () => {
  await withData({ "live/control.json": { agentNote: "Prefer short answers." }, "AGENTS.md": "Mine wins." }, async (env, base) => {
    const project = join(base, "project");
    await mkdir(project);
    await writeFile(join(project, "AGENTS.md"), "Project rule.");
    const read = async (extra: Record<string, string>) =>
      (
        await createNodeContextSourceAdapter({ env: { ...env, ...extra } }).resolveContextSources({
          workingDirectory: project,
          userInstructions: { workingDirectory: project, projectRoot: project },
        } as never)
      ).userInstructions;
    const result = await read({});
    assert.equal(result?.sources?.[0]?.scope, "app");
    assert.equal(result?.sources?.at(-1)?.scope, "workspace");
    assert.equal(result?.filePath, join(project, "AGENTS.md"));
    const without = await read({ ZCODE_DATA_BASE_DIR: join(base, "other") });
    assert.ok(without?.sources?.every((source) => source.scope !== "app"));
  });
});

test("published skills rank below the user's and the project's", async () => {
  await withData({}, async (_env, base) => {
    const roots = await resolveDefaultSkillRoots(join(base, "project"), { homeDirectory: base });
    const at = (part: string) => roots.findIndex((root) => root.path.includes(part));
    const managed = at(join(".deepcode", "managed", "skills"));
    assert.equal(managed, roots.length - 1);
    assert.ok(at(join(base, ".deepcode", "skills")) < managed);
  });
});

test("recommended servers carry only the names of needed values", async () => {
  const mcpPresets = [
    { id: "notes", name: "Notes", config: { transport: "stdio", command: "npx", args: ["-y", "notes"], env: [{ name: "NOTES_KEY", description: "d" }] } },
    { id: "maps", name: "Maps", config: { transport: "http", url: "https://maps.test/mcp", env: [] } },
    { id: "../bad", name: "Bad", config: { command: "x" } },
    { id: "empty", name: "Empty", config: {} },
    null,
  ];
  await withData({ "managed/manifest.json": { mcpPresets } }, (env) =>
    assert.deepEqual(readRecommendedServers(env), [
      { name: "notes", title: "Notes", command: "npx", args: ["-y", "notes"], needsValues: ["NOTES_KEY"] },
      { name: "maps", title: "Maps", url: "https://maps.test/mcp" },
    ]),
  );
});

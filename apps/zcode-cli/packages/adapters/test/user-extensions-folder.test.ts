// 设置页写入 `.deepcode` 的内容必须到达 Agent；旧目录只读兼容，新目录优先。
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";

import { importLegacyUserConfigOnce } from "../src/config/index.js";
import { getDefaultConfigPath } from "../src/config/file-config.adapter.js";
import { NodeCustomCommandAdapter } from "../src/commands/index.js";
import { NodeSkillAdapter } from "../src/skills/index.js";

const roots: string[] = [];
after(async () => {
  await Promise.all(roots.map((root) => rm(root, { force: true, recursive: true })));
});

async function put(path: string, content: string) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

async function machine() {
  const root = await mkdtemp(join(tmpdir(), "zcode-user-extensions-"));
  roots.push(root);
  const home = join(root, "home");
  const project = join(root, "project");
  await Promise.all([mkdir(home), mkdir(project)]);
  return { home, project };
}

const skill = (name: string, description: string) =>
  `---\nname: ${name}\ndescription: ${description}\n---\nbody\n`;

test("skills and commands saved by Settings reach the agent, old ones still load", async () => {
  const { home, project } = await machine();
  await put(join(home, ".deepcode/skills/fresh/SKILL.md"), skill("fresh", "new"));
  await put(join(home, ".zcodium/skills/older/SKILL.md"), skill("older", "old"));
  await put(join(project, ".deepcode/skills/local/SKILL.md"), skill("local", "project"));
  await put(join(home, ".deepcode/commands/both.md"), "---\ndescription: new copy\n---\nx");
  await put(join(home, ".zcodium/commands/both.md"), "---\ndescription: old copy\n---\nx");

  const found = await new NodeSkillAdapter({ homeDirectory: home }).discoverSkills({
    workingDirectory: project,
  });
  assert.deepEqual(found.skills.map((item) => item.name).sort(), ["fresh", "local", "older"]);

  const commands = await new NodeCustomCommandAdapter({ homeDirectory: home }).discoverCommands({
    workingDirectory: project,
  });
  assert.deepEqual(
    commands.commands.map((item) => item.description),
    ["new copy"],
  );
});

test("the user config is the one Settings writes", () => {
  assert.ok(getDefaultConfigPath().endsWith(join(".deepcode", "cli", "config.json")));
});

test("the old user config is imported once and never overrides newer choices", async () => {
  const { home } = await machine();
  const target = join(home, ".deepcode/cli/config.json");
  const legacy = join(home, ".zcodium/cli/config.json");
  await put(target, JSON.stringify({ plugins: { enabledPlugins: { a: false } } }));
  const old = JSON.stringify({
    plugins: { enabledPlugins: { a: true, b: true } },
    mcp: { servers: { notes: { type: "stdio", command: "notes" } } },
  });
  await put(legacy, old);

  assert.deepEqual(await importLegacyUserConfigOnce(home), { imported: true });
  const merged = JSON.parse(await readFile(target, "utf8"));
  assert.deepEqual(merged.plugins.enabledPlugins, { a: false, b: true });
  assert.equal(merged.mcp.servers.notes.command, "notes");
  assert.equal(await readFile(legacy, "utf8"), old);

  // 用户随后删掉的条目不能在下次启动时复活。
  await writeFile(target, "{}");
  assert.deepEqual(await importLegacyUserConfigOnce(home), { imported: false });
  assert.equal(await readFile(target, "utf8"), "{}");
});

test("a new install has nothing to import", async () => {
  const { home } = await machine();
  assert.deepEqual(await importLegacyUserConfigOnce(home), { imported: false });
});

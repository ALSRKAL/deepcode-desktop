// 用户同意添加的技能与 MCP server 必须落在设置页使用的位置，且不覆盖已有内容。
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createNodeSkillAdapter } from "@zcode/adapters/skills";
import type { McpServerConfig } from "@zcode/contracts";
import { createExtensionService } from "../src/app/extension-service.js";
import { withToolSwitchAnswers } from "../src/app/tool-switch-service.js";

const logger = { info() {}, warn() {}, debug() {}, error() {}, child: () => logger } as never;
const trace = {} as never;
const NOTES: McpServerConfig = { type: "stdio", command: "npx", args: ["notes"], enabled: true };

async function withService(
  run: (context: {
    home: string;
    configPath: string;
    added: Record<string, McpServerConfig>;
    service: ReturnType<typeof createExtensionService>;
    names: () => Promise<{ name: string; description: string }[]>;
  }) => Promise<void>,
) {
  const home = await mkdtemp(join(tmpdir(), "extension-service-"));
  try {
    const configPath = join(home, "config.json");
    await writeFile(configPath, JSON.stringify({ ui: { locale: "ar" }, mcp: { servers: { old: NOTES } } }));
    const skills = createNodeSkillAdapter({ homeDirectory: home });
    const added: Record<string, McpServerConfig> = {};
    const service = createExtensionService({
      addedServers: added,
      configuredMcpServers: { old: NOTES },
      getSkillPort: () => skills,
      homeDirectory: home,
      logger,
      userConfigPath: configPath,
      workingDirectory: home,
    });
    await run({
      home,
      configPath,
      added,
      service,
      names: async () => (await skills.discoverSkills({ workingDirectory: home })).skills,
    });
  } finally {
    await rm(home, { force: true, recursive: true });
  }
}

test("an added skill is found again with its description, and is not replaced", async () => {
  await withService(async ({ home, service, names }) => {
    const skill = {
      name: "montage",
      description: 'Cuts videos: "short" ones\nand joins them',
      instructions: "# Steps\n\nUse ffmpeg.",
      source: "https://a.example/montage",
    };
    assert.equal(await service.addSkill(skill, trace), "added");
    const [found] = await names();
    assert.equal(found!.name, "montage");
    assert.match(found!.description, /Cuts videos: .*short.* ones and joins them/u);
    const file = await readFile(join(home, ".deepcode/skills/montage/SKILL.md"), "utf8");
    assert.match(file, /Use ffmpeg\.\n\nSource: https:\/\/a\.example\/montage/u);
    assert.equal(await service.addSkill({ ...skill, instructions: "other" }, trace), "exists");
  });
});

test("an added server is saved next to the user's own settings and can be taken back", async () => {
  await withService(async ({ configPath, added, service }) => {
    const read = async () => JSON.parse(await readFile(configPath, "utf8"));
    assert.equal(await service.addMcpServer("old", NOTES, trace), "exists");
    assert.equal(await service.addMcpServer("notes", NOTES, trace), "added");
    assert.deepEqual((await read()).mcp.servers, { old: NOTES, notes: NOTES });
    assert.equal((await read()).ui.locale, "ar");
    assert.deepEqual(Object.keys(added), ["notes"]);

    await service.removeMcpServer("old", trace);
    await service.removeMcpServer("notes", trace);
    assert.deepEqual((await read()).mcp.servers, { old: NOTES });
  });
});

test("not now: nothing is asked twice in a turn, and the agent offers text to copy", async () => {
  let asked = 0;
  const broker = withToolSwitchAnswers({
    requestPermission: async () => {
      asked += 1;
      return { decision: "deny", resolvedAt: new Date() };
    },
  } as never);
  const request = {
    toolName: "AddExtension",
    turnId: "1",
    input: { kind: "skill", name: "montage" },
  } as never;
  const first = await broker.requestPermission(request);
  await broker.requestPermission(request);
  assert.equal(asked, 1);
  assert.match(String(first.reason), /exact text to copy/u);
});

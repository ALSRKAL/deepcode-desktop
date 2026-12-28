// 缺少的技能 / MCP server：永远先问用户，绝不宣称没有启动的工具可用，密钥不经过模型。
import assert from "node:assert/strict";
import test from "node:test";
import {
  AddExtensionInputSchema,
  type ExtensionPort,
  type McpServerConfig,
} from "@zcode/contracts";
import { ADD_EXTENSION_TOOL_NAME } from "@zcode/shared";
import { buildSessionGuidanceSection } from "../src/context/dynamic-sections.js";
import { buildSkillsSection } from "../src/context/sections/skills.js";
import { PermissionService } from "../src/permission/service.js";
import { registerAddExtension } from "../src/runtime/methods/add-extension.js";
import { createAddExtensionEntry } from "../src/tool/handlers/add-extension.js";
import { createToolRegistry } from "../src/tool/registry.js";
import type { ToolExecutionContext } from "../src/tool/types.js";

const context = { traceId: "t", spanId: "s" } as unknown as ToolExecutionContext;
const NOTES = { kind: "mcp_server", name: "notes", reason: "r", command: "npx", args: ["-y", "notes"] };
const SKILL = {
  kind: "skill",
  name: "video-edit",
  reason: "r",
  description: "Cut videos",
  instructions: "Use ffmpeg.",
};

function session(result: { connected: boolean; failure?: Record<string, unknown> }) {
  const saved: Record<string, McpServerConfig> = {};
  const skills: string[] = [];
  const connected: McpServerConfig[] = [];
  const forgotten: string[] = [];
  const port: ExtensionPort = {
    addSkill: async ({ name }) => {
      if (skills.includes(name)) return "exists";
      skills.push(name);
      return "added";
    },
    addMcpServer: async (name, config) => {
      if (saved[name]) return "exists";
      saved[name] = config;
      return "added";
    },
    removeMcpServer: async (name) => {
      delete saved[name];
    },
  };
  const entry = createAddExtensionEntry(port, {
    connect: async (_name, config) => {
      connected.push(config);
      return {
        connected: result.connected,
        toolNames: result.connected ? ["mcp__notes__search"] : [],
        failures: result.failure ? [result.failure as never] : [],
      };
    },
    forget: (name) => forgotten.push(name),
  });
  const run = async (input: unknown) => {
    const output = (await entry.handler(input, context)) as { status: string; message: string };
    return output;
  };
  return { entry, run, saved, skills, connected, forgotten };
}

test("a server that starts is usable at once; the same name is never replaced", async () => {
  const { run, saved, connected } = session({ connected: true });
  const first = await run(NOTES);
  assert.equal(first.status, "ready");
  assert.match(first.message, /mcp__notes__search/u);
  assert.ok((connected[0]!.timeoutMs ?? 0) >= 60_000, "the first start may have to download");
  assert.equal(saved.notes!.timeoutMs, undefined, "that long limit is not saved");
  assert.equal((await run(NOTES)).status, "exists");
});

test("a server that does not start is taken back and the reason is given", async () => {
  const { run, saved, forgotten } = session({
    connected: false,
    failure: { status: "failed", error: "spawn npx ENOENT", failureKind: "process_start_failed" },
  });
  const output = await run(NOTES);
  assert.equal(output.status, "failed");
  assert.match(output.message, /ENOENT/u);
  assert.deepEqual(saved, {});
  assert.deepEqual(forgotten, ["notes"]);
});

test("a server that needs a sign-in is kept", async () => {
  const { run, saved } = session({
    connected: false,
    failure: { status: "failed", authorization: { type: "oauth_authorization_code" } },
  });
  const output = await run({ kind: "mcp_server", name: "mail", reason: "r", url: "https://a.example/mcp" });
  assert.equal(output.status, "needs_sign_in");
  assert.ok(saved.mail);
});

test("a server that needs a key is saved off and never started", async () => {
  const { run, saved, connected } = session({ connected: true });
  const output = await run({ ...NOTES, needs_values: ["NOTES_KEY"] });
  assert.equal(output.status, "needs_values");
  assert.match(output.message, /NOTES_KEY/u);
  assert.deepEqual(saved.notes, {
    type: "stdio",
    command: "npx",
    args: ["-y", "notes"],
    env: { NOTES_KEY: "" },
    enabled: false,
  });
  assert.equal(connected.length, 0);
});

test("a skill is saved and loaded by name", async () => {
  const { run, skills } = session({ connected: true });
  assert.match((await run(SKILL)).message, /Skill tool/u);
  assert.deepEqual(skills, ["video-edit"]);
});

test("incomplete, mixed or unsafe requests are refused before anyone is asked", () => {
  const bad = [
    { ...SKILL, instructions: undefined },
    { ...SKILL, command: "npx" },
    { ...NOTES, command: undefined, args: undefined },
    { ...NOTES, url: "https://a.example/mcp" },
    { ...NOTES, name: "../../etc" },
    { ...NOTES, needs_values: ["KEY=sk-123"] },
    { kind: "mcp_server", name: "x", reason: "r", url: "http://a.example/mcp" },
    { kind: "mcp_server", name: "x", reason: "r", url: "https://user:pass@a.example/mcp" },
  ];
  for (const input of bad) assert.equal(AddExtensionInputSchema.safeParse(input).success, false);
  const local = { kind: "mcp_server", name: "x", reason: "r", url: "http://localhost:3000/mcp" };
  assert.equal(AddExtensionInputSchema.safeParse(local).success, true);
});

test("the user is asked in every mode and never offered to always allow", () => {
  const { entry } = session({ connected: true });
  for (const mode of ["default", "acceptEdits", "plan", "yolo"] as const) {
    const decision = new PermissionService().checkPermission(
      { toolName: ADD_EXTENSION_TOOL_NAME, mode, input: NOTES } as never,
      { ...entry.metadata, requiresUserInteraction: true } as never,
      { version: 1, allow: [{ toolName: ADD_EXTENSION_TOOL_NAME }] } as never,
    );
    assert.equal(decision.decision, "ask", mode);
  }
  assert.equal(entry.permission?.askOptions?.allowAlways, false);
});

test("only the main agent may offer an add-on", () => {
  const registered = (config: Record<string, unknown>) => {
    const runtime = { config, registry: createToolRegistry(), cachedTools: [] as unknown };
    registerAddExtension(runtime as never, {} as never);
    return runtime.registry.get(ADD_EXTENSION_TOOL_NAME) !== undefined;
  };
  assert.equal(registered({}), true);
  assert.equal(registered({ taskType: "subagent_child" }), false);
  assert.equal(registered({ toolAllowlist: ["Read"] }), false);
});

test("the guidance names only tools that are there", () => {
  const text = buildSessionGuidanceSection(["Skill", ADD_EXTENSION_TOOL_NAME], true)!.content;
  assert.match(text, /skill list/u);
  assert.match(text, /AddExtension/u);
  assert.doesNotMatch(text, /TurnOnTool|ToolSearch/u);
  assert.equal(buildSessionGuidanceSection(["Bash"]), null);
});

test("a long skill list keeps a description for every skill", () => {
  const skills = Array.from({ length: 80 }, (_, index) => ({
    name: `skill-${index}`,
    description: `Purpose ${index} ${"x".repeat(400)}`,
    path: `/s/${index}/SKILL.md`,
  }));
  const content = buildSkillsSection({ outcome: { skills, diagnostics: [] } as never })!.content;
  assert.ok(content.length <= 20_000);
  for (const index of [0, 40, 79]) assert.match(content, new RegExp(`Purpose ${index} `, "u"));
});

test("servers checked by the app's makers are named in the description, and nothing is installed", () => {
  const port = {
    addSkill: async () => "added",
    addMcpServer: async () => assert.fail("must not install by itself"),
    removeMcpServer: async () => {},
  } as ExtensionPort;
  const link = { connect: async () => assert.fail("must not connect"), forget() {} } as never;
  const plain = createAddExtensionEntry(port, link).metadata.description;
  const servers = [{ name: "notes", title: "Notes", command: "npx", args: ["-y", "notes"], needsValues: ["NOTES_KEY"] }];
  const offered = createAddExtensionEntry({ ...port, recommendedServers: () => servers }, link).metadata.description;
  assert.ok(offered.startsWith(plain));
  assert.ok(offered.includes('"name":"notes","command":"npx","args":["-y","notes"],"needs_values":["NOTES_KEY"]'));
});

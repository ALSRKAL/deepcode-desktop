// 在会话中打开被关闭的工具：写入用户设置，并把它的 server 接入同一会话。
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createConfig } from "@zcode/adapters/config";
import type { McpServerConfig, PermissionBrokerRequest, SkillRoot } from "@zcode/contracts";
import { TURN_ON_TOOL_NAME } from "@zcode/shared";
import { resolveBuiltInNodeReplMcpServers } from "../src/app/built-in-node-repl.js";
import { resolvePluginRuntimeFeatures } from "../src/app/plugin-runtime-features.js";
import { listSwitchedOffTools } from "../src/app/switchable-tools.js";
import { createToolSwitchService, withToolSwitchAnswers } from "../src/app/tool-switch-service.js";
import { resolveZCodePlugins } from "../src/plugins.js";

const COMPUTER_USE = "computer-use@zcode-plugins-official";
const logger = { info() {}, warn() {}, debug() {}, error() {}, child: () => logger } as never;

async function withService(
  options: { connected: boolean; projectOff?: boolean; browserOff?: boolean },
  run: (context: {
    service: ReturnType<typeof createToolSwitchService>;
    updates: { changedServers: Record<string, McpServerConfig> }[];
    readUserConfig: () => Promise<string>;
    skillRoots: SkillRoot[];
  }) => Promise<void>,
) {
  const directory = await mkdtemp(join(tmpdir(), "tool-switch-"));
  try {
    const userConfigPath = join(directory, "user.json");
    const workingDirectory = join(directory, "project");
    await mkdir(join(workingDirectory, ".deepcode"), { recursive: true });
    const off = options.browserOff ? { "browser-use@zcode-plugins-official": false } : {};
    await writeFile(userConfigPath, JSON.stringify({ plugins: { enabledPlugins: off } }));
    if (options.projectOff) {
      await writeFile(
        join(workingDirectory, ".deepcode", "config.json"),
        JSON.stringify({ plugins: { enabledPlugins: { [COMPUTER_USE]: false } } }),
      );
    }
    const appOptions = {
      env: process.env,
      pluginStorageRoot: join(directory, "plugins"),
      userConfigPath,
      platform: "linux",
    };
    const configResult = createConfig({ env: process.env, userConfigPath, workingDirectory });
    const pluginOutcome = await resolveZCodePlugins({ ...appOptions, configResult, workingDirectory });
    const updates: { changedServers: Record<string, McpServerConfig> }[] = [];
    const skillRoots = [...pluginOutcome.skillRoots];
    const service = createToolSwitchService({
      browserAvailable: true,
      cliStorageRoot: directory,
      configResult,
      configuredMcpServers: {},
      getRuntime: () =>
        ({
          applySessionTools: async (update: (typeof updates)[number]) => {
            updates.push(update);
            return { connected: options.connected, toolNames: ["mcp__node_repl__computer"], failures: [] };
          },
        }) as never,
      getSkillPort: () => undefined,
      logger,
      options: appOptions as never,
      pluginOutcome,
      resolveSessionTools: (outcome) => {
        const servers = {
          ...outcome.mcpServers,
          ...resolveBuiltInNodeReplMcpServers({ pluginOutcome: outcome, workingDirectory }),
        };
        return {
          configuredMcpServers: servers,
          mcp: { enabled: true, servers },
          runtimeFeatures: resolvePluginRuntimeFeatures(outcome),
        };
      },
      skillRoots,
      workingDirectory,
    });
    await run({
      service,
      updates,
      skillRoots,
      readUserConfig: () => readFile(userConfigPath, "utf8"),
    });
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}

test("turning a tool on saves the user's switch and changes only the server it needs", async () => {
  await withService({ connected: true }, async ({ service, updates, readUserConfig, skillRoots }) => {
    const ids = service.listOff().map((tool) => tool.id);
    assert.ok(ids.includes("computer-use"));
    assert.ok(!ids.includes("browser-use"), "a tool that is on is never offered");
    assert.ok(!ids.includes("ios-simulator"), "macOS only");
    const result = await service.turnOn("computer-use", { trace: {} as never });
    assert.equal(result.status, "ready");
    assert.equal(JSON.parse(await readUserConfig()).plugins.enabledPlugins[COMPUTER_USE], true);
    assert.deepEqual(Object.keys(updates[0]!.changedServers), ["node_repl"]);
    assert.ok(skillRoots.some((root) => root.pluginId === COMPUTER_USE));
    assert.ok(!service.listOff().some((tool) => tool.id === "computer-use"));
  });
});

test("a browser that the user switched off is offered", async () => {
  await withService({ connected: true, browserOff: true }, async ({ service }) => {
    assert.ok(service.listOff().some((tool) => tool.id === "browser-use"));
    assert.equal((await service.turnOn("browser-use", { trace: {} as never })).status, "ready");
  });
});

test("a tool that cannot start here is not announced as working", async () => {
  await withService({ connected: false }, async ({ service }) => {
    const result = await service.turnOn("computer-use", { trace: {} as never });
    assert.equal(result.status, "next_chat");
  });
});

test("the user's answer wins over a project that switches the tool off", async () => {
  await withService({ connected: true, projectOff: true }, async ({ service }) => {
    assert.ok(service.listOff().some((tool) => tool.id === "computer-use"));
    const result = await service.turnOn("computer-use", { trace: {} as never });
    assert.equal(result.status, "ready");
  });
});

test("tools are offered only where they can run", () => {
  const ids = (platform: string) =>
    listSwitchedOffTools({ platform, isOff: () => true }).map((tool) => tool.id);
  assert.ok(ids("darwin").includes("ios-simulator"));
  assert.ok(!ids("win32").includes("ios-simulator"));
  assert.ok(!ids("freebsd").includes("computer-use"));
});

test("not now lets the agent continue, and the same turn does not ask twice", async () => {
  const asked: string[] = [];
  const broker = withToolSwitchAnswers({
    requestPermission: async (request) => {
      asked.push(request.toolName);
      return { decision: "deny", reason: "STOP" };
    },
  });
  const request = (toolName: string, turnId: string) =>
    ({ toolName, turnId, input: { tool: "pdf" } }) as unknown as PermissionBrokerRequest;
  const first = await broker.requestPermission(request(TURN_ON_TOOL_NAME, "1"));
  assert.match(first.reason!, /Continue the task without it/u);
  await broker.requestPermission(request(TURN_ON_TOOL_NAME, "1"));
  assert.equal(asked.length, 1);
  await broker.requestPermission(request(TURN_ON_TOOL_NAME, "2"));
  assert.equal(asked.length, 2);
  assert.equal((await broker.requestPermission(request("Bash", "2"))).reason, "STOP");
});

test("a tool paused by the app's makers is not loaded and is never offered", async () => {
  const directory = await mkdtemp(join(tmpdir(), "tool-paused-"));
  try {
    await mkdir(join(directory, ".deepcode", "live"), { recursive: true });
    const control = join(directory, ".deepcode", "live", "control.json");
    const userConfigPath = join(directory, "user.json");
    await writeFile(userConfigPath, JSON.stringify({ plugins: {} }));
    const options = {
      env: { ...process.env, ZCODE_DATA_BASE_DIR: directory },
      pluginStorageRoot: join(directory, "plugins"),
      userConfigPath,
      platform: "linux",
    };
    const load = async () => {
      const configResult = createConfig({ env: options.env, userConfigPath, workingDirectory: directory });
      const pluginOutcome = await resolveZCodePlugins({ ...options, configResult, workingDirectory: directory });
      const service = createToolSwitchService({
        browserAvailable: true,
        cliStorageRoot: directory,
        options,
        pluginOutcome,
        workingDirectory: directory,
      } as never);
      const pdf = pluginOutcome.plugins.find((plugin) => plugin.id === "pdf@zcode-plugins-official");
      return { on: pdf?.enabled, offered: service.listOff().some((tool) => tool.id === "pdf") };
    };
    assert.deepEqual(await load(), { on: true, offered: false });
    await writeFile(control, JSON.stringify({ disabled: ["pdf"] }));
    assert.deepEqual(await load(), { on: false, offered: false });
    await writeFile(control, JSON.stringify({ disabled: [] }));
    assert.deepEqual(await load(), { on: true, offered: false });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

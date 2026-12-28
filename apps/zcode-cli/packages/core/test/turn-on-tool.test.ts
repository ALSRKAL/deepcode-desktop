// 被关闭的工具：模型只在有工具被关闭时才看到 TurnOnTool，并且永远要问用户。
import assert from "node:assert/strict";
import test from "node:test";
import type { McpToolDescriptor, SwitchedOffTool, ToolSwitchPort } from "@zcode/contracts";
import { BROWSER_TOOL_NAME } from "@zcode/shared/browser-tool";
import { TURN_ON_TOOL_NAME } from "@zcode/shared";
import { PermissionService } from "../src/permission/service.js";
import { resolveToolApproval } from "../src/tool/executor/approval-gate.js";
import { refreshMcpToolsIfChanged } from "../src/runtime/methods/mcp.js";
import { applySessionTools, registerTurnOnTool } from "../src/runtime/methods/tool-switch.js";
import { createToolRegistry } from "../src/tool/registry.js";
import type { ToolExecutionContext } from "../src/tool/types.js";

const BROWSER: SwitchedOffTool = { id: "browser-use", whenToUse: "search the internet" };
const PDF: SwitchedOffTool = { id: "pdf", whenToUse: "PDF files" };
const context = { traceId: "t", spanId: "s" } as unknown as ToolExecutionContext;

function session(off: SwitchedOffTool[], config: Record<string, unknown> = {}) {
  const state = { off: [...off], asked: [] as string[] };
  const port: ToolSwitchPort = {
    listOff: () => state.off,
    turnOn: async (id) => {
      state.asked.push(id);
      state.off = state.off.filter((tool) => tool.id !== id);
      return { status: "ready", toolNames: [BROWSER_TOOL_NAME], skillNames: ["pdf:pdf"] };
    },
  };
  const runtime = { config, registry: createToolRegistry(), cachedTools: [] as unknown };
  registerTurnOnTool(runtime as never, port);
  return { port, runtime, state, entry: () => runtime.registry.get(TURN_ON_TOOL_NAME) };
}

test("the tool exists only while something is switched off, and names exactly that", async () => {
  assert.equal(session([]).entry(), undefined);
  const { entry, state } = session([BROWSER, PDF]);
  assert.match(entry()!.metadata.description!, /- browser-use: search the internet\n- pdf: PDF files/u);
  assert.doesNotMatch(entry()!.metadata.description!, /computer-use/u);

  const result = await entry()!.handler({ tool: "browser-use", reason: "أبحث عن السعر" }, context);
  assert.deepEqual(state.asked, ["browser-use"]);
  assert.match(
    entry()!.formatModelContent!(result) as string,
    /mcp__node_repl__browser.*pdf:pdf.*Continue/u,
  );
  // 打开之后不能再推荐同一个工具。
  assert.doesNotMatch(entry()!.metadata.description!, /browser-use/u);
  await entry()!.handler({ tool: "pdf", reason: "r" }, context);
  assert.equal(entry(), undefined);
});

test("only the main agent may ask, and tool limits of the session are respected", () => {
  assert.equal(session([PDF], { taskType: "subagent_child" }).entry(), undefined);
  assert.equal(session([PDF], { toolAllowlist: ["Read"] }).entry(), undefined);
  assert.equal(session([PDF], { toolDisallowlist: [TURN_ON_TOOL_NAME] }).entry(), undefined);
});

test("the user is asked in every mode and never offered to always allow", () => {
  const entry = session([PDF]).entry()!;
  for (const mode of ["default", "acceptEdits", "plan", "yolo"] as const) {
    const decision = new PermissionService().checkPermission(
      { toolName: TURN_ON_TOOL_NAME, mode, input: { tool: "pdf" } } as never,
      { ...entry.metadata, requiresUserInteraction: true } as never,
      { version: 1, allow: [{ toolName: TURN_ON_TOOL_NAME }] } as never,
    );
    assert.equal(decision.decision, "ask", mode);
  }
  const approval = resolveToolApproval({} as never, {} as never, entry, {}, {} as never);
  assert.deepEqual(approval, { gate: "ask", optionsPolicy: "no-always-allow" });
});

test("a tool or reason outside the offer is rejected before the user is asked", () => {
  const schema = session([PDF]).entry()!.runtimeInputSchema as {
    safeParse(input: unknown): { success: boolean };
  };
  assert.equal(schema.safeParse({ tool: "pdf", reason: "r" }).success, true);
  assert.equal(schema.safeParse({ tool: "computer-use", reason: "r" }).success, false);
  assert.equal(schema.safeParse({ tool: "pdf", reason: " " }).success, false);
});

function liveSession(status: "connected" | "failed") {
  const descriptor = {
    name: BROWSER_TOOL_NAME,
    serverName: "node_repl",
    toolName: "browser",
    description: "",
    inputSchema: { type: "object" },
  } as unknown as McpToolDescriptor;
  // 只给界面用的工具：注册了，但模型看不到。
  const uiOnly = { ...descriptor, name: "mcp__node_repl__viewer", toolName: "viewer" };
  let tools: McpToolDescriptor[] = [];
  const runtime = {
    config: { mcp: { enabled: true, servers: {} } } as Record<string, unknown>,
    mcpToolsRegistered: true,
    // 换掉连接后版本号恰好相同，也必须重新列出工具。
    mcpToolListRevision: 1,
    registry: createToolRegistry(),
    getTools(): { name: string }[] {
      return runtime.registry
        .list()
        .filter((name) => name !== uiOnly.name)
        .map((name) => ({ name }));
    },
    invalidateToolCache: () => undefined,
    initializeMcp: async () => undefined,
    refreshMcpToolsIfChanged,
    mcpPort: {
      connectServer: async () => {
        if (status === "connected") tools = [descriptor, uiOnly];
        return { status };
      },
      listTools: async () => tools,
      toolListRevision: () => 1,
    },
  };
  const update = {
    mcp: { enabled: true, servers: { node_repl: {} } },
    runtimeFeatures: { browserUse: true },
    pluginReferenceCatalog: undefined,
    changedServers: { node_repl: {} },
  };
  return { runtime, run: () => applySessionTools.call(runtime as never, update as never, {} as never) };
}

test("a server connected mid-conversation gives its tools to the same conversation", async () => {
  const { runtime, run } = liveSession("connected");
  assert.deepEqual(await run(), {
    connected: true,
    toolNames: [BROWSER_TOOL_NAME],
    failures: [],
  });
  assert.deepEqual(runtime.config.runtimeFeatures, { browserUse: true });
});

test("a server that fails to start is reported, not claimed", async () => {
  assert.deepEqual(await liveSession("failed").run(), {
    connected: false,
    toolNames: [],
    failures: [{ status: "failed" }],
  });
});

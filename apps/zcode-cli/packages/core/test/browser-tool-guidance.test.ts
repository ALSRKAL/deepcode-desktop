// 系统提示在 MCP 连接前就固定：首轮必须已经知道何时该用浏览器，而没有浏览器时绝不能提到它。
import assert from "node:assert/strict";
import test from "node:test";
import { BROWSER_TOOL_NAME, BROWSER_TOOL_SERVER_NAME } from "@zcode/shared/browser-tool";

import { buildSessionGuidanceSection } from "../src/context/dynamic-sections.js";
import { resolveGuidanceToolNames } from "../src/runtime/methods/context.js";

type Runtime = Parameters<typeof resolveGuidanceToolNames>[0];

function runtime(overrides: Record<string, unknown> = {}, config: Record<string, unknown> = {}) {
  return {
    browserControlPort: {},
    mcpToolsRegistered: false,
    getTools: () => [{ name: "Bash" }],
    config: {
      runtimeFeatures: { browserUse: true },
      mcp: { enabled: true, servers: { [BROWSER_TOOL_SERVER_NAME]: {} } },
      ...config,
    },
    ...overrides,
  } as unknown as Runtime;
}

const knowsBrowser = (value: Runtime) =>
  resolveGuidanceToolNames(value, undefined).includes(BROWSER_TOOL_NAME);

test("the first request already says when to use the browser", () => {
  const names = resolveGuidanceToolNames(runtime(), undefined);
  assert.deepEqual(names, ["Bash", BROWSER_TOOL_NAME]);
  const guidance = buildSessionGuidanceSection(names)?.content ?? "";
  assert.match(guidance, /Use it without being asked/u);
  assert.match(guidance, /only asked to run, open or show the project, change nothing/u);
});

test("the browser is not mentioned when it cannot be there", () => {
  assert.equal(knowsBrowser(runtime({ browserControlPort: undefined })), false);
  assert.equal(knowsBrowser(runtime({}, { runtimeFeatures: { browserUse: false } })), false);
  assert.equal(knowsBrowser(runtime({}, { mcp: { enabled: true, servers: {} } })), false);
  assert.equal(knowsBrowser(runtime({}, { toolDisallowlist: [BROWSER_TOOL_NAME] })), false);
  assert.equal(knowsBrowser(runtime({}, { toolAllowlist: ["Bash"] })), false);
  assert.doesNotMatch(buildSessionGuidanceSection(["Bash"])?.content ?? "", /own browser/u);
});

test("once the servers are connected only the real tool list counts", () => {
  assert.equal(knowsBrowser(runtime({ mcpToolsRegistered: true })), false);
  const connected = runtime({
    mcpToolsRegistered: true,
    getTools: () => [{ name: BROWSER_TOOL_NAME }],
  });
  assert.deepEqual(resolveGuidanceToolNames(connected, undefined), [BROWSER_TOOL_NAME]);
});

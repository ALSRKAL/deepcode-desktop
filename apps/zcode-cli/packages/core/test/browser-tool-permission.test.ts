import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { PermissionRuleset } from "@zcode/contracts";
import { BROWSER_TOOL_NAME } from "@zcode/shared/browser-tool";
import { buildSessionGuidanceSection } from "../src/context/dynamic-sections.js";
import { resolveBrowserToolRulePolicy } from "../src/permission/browser-tool-policy.js";
import { PermissionService } from "../src/permission/service.js";
import {
  forgetBrowserPageUrl,
  getBrowserPageUrl,
  recordBrowserPageUrl,
} from "../src/repl/browser-page-state.js";

const service = new PermissionService();

function decide(
  input: Record<string, unknown>,
  options: {
    page?: string;
    mode?: "build" | "plan" | "edit";
    tool?: string;
    rules?: PermissionRuleset;
  } = {},
) {
  const toolName = options.tool ?? BROWSER_TOOL_NAME;
  return service.checkPermission(
    {
      toolName,
      input,
      riskLevel: "high",
      mode: options.mode ?? "build",
      planEnabled: options.mode === "plan",
      workingDirectory: "/home/user/shop",
      browserPageUrl: options.page,
    },
    { sideEffectScope: "network", needsApproval: true },
    options.rules,
    toolName === BROWSER_TOOL_NAME
      ? resolveBrowserToolRulePolicy(input, options.page)
      : undefined,
  );
}

const rules = (behavior: "allow" | "ask" | "deny", ruleContent: string): PermissionRuleset =>
  ({ version: 1, [behavior]: [{ toolName: BROWSER_TOOL_NAME, ruleContent }] }) as PermissionRuleset;

describe("browser approvals", () => {
  it("does not interrupt the user for their own local pages", () => {
    assert.equal(decide({ action: "open", url: "http://localhost:3000" }).decision, "allow");
    assert.equal(decide({ action: "open", url: "index.html" }).decision, "allow");
    assert.equal(
      decide({ action: "click", target: "Save" }, { page: "http://localhost:3000/" }).decision,
      "allow",
    );
  });

  it("asks for other sites, also in plan mode", () => {
    for (const mode of ["build", "edit", "plan"] as const) {
      assert.equal(decide({ action: "open", url: "https://example.com" }, { mode }).decision, "ask");
      assert.equal(
        decide({ action: "click", target: "Buy" }, { page: "https://example.com/", mode }).decision,
        "ask",
        mode,
      );
    }
  });

  it("does not widen approvals of other tools", () => {
    assert.equal(
      decide({ action: "open", url: "http://localhost:3000" }, { tool: "mcp__other__browser" })
        .decision,
      "ask",
    );
  });

  it("remembers an approval for that site only", () => {
    const allowed = rules("allow", "example.com");
    assert.equal(
      decide({ action: "open", url: "https://example.com/a" }, { rules: allowed }).decision,
      "allow",
    );
    assert.equal(
      decide({ action: "open", url: "https://other.example" }, { rules: allowed }).decision,
      "ask",
    );
    assert.equal(
      decide({ action: "click", target: "x" }, { page: "https://other.example/", rules: allowed })
        .decision,
      "ask",
    );
  });

  it("offers to remember only when it knows the site", () => {
    const known = resolveBrowserToolRulePolicy(
      { action: "click", target: "Buy" },
      "https://shop.example/cart",
    );
    assert.deepEqual(known.suggestedPermissionUpdates[0]?.rules, [
      { toolName: BROWSER_TOOL_NAME, ruleContent: "shop.example" },
    ]);
    assert.equal(known.optionsPolicy, undefined);
    const unknown = resolveBrowserToolRulePolicy({ action: "click", target: "Buy" }, undefined);
    assert.deepEqual(unknown.suggestedPermissionUpdates, []);
    assert.equal(unknown.optionsPolicy, "no-always-allow");
  });

  it("lets a project rule block the browser even on a local page", () => {
    assert.equal(
      decide({ action: "open", url: "http://localhost:3000" }, { rules: rules("deny", "localhost") })
        .decision,
      "deny",
    );
  });
});

describe("the page a session is on", () => {
  afterEach(() => forgetBrowserPageUrl("s1"));

  it("comes only from browser results of that session", () => {
    recordBrowserPageUrl("s1", { "zcode/browserUse": true, browser_use: { url: "http://localhost:1/" } });
    assert.equal(getBrowserPageUrl("s1"), "http://localhost:1/");
    assert.equal(getBrowserPageUrl("s2"), undefined);
    recordBrowserPageUrl("s1", { browser_use: { url: "https://evil.example/" } });
    assert.equal(getBrowserPageUrl("s1"), "http://localhost:1/");
    recordBrowserPageUrl("s1", { "zcode/browserUse": true });
    assert.equal(getBrowserPageUrl("s1"), undefined);
  });
});

describe("browser guidance", () => {
  it("is given only when the session has the browser", () => {
    const text = (tools: string[]) =>
      JSON.stringify(buildSessionGuidanceSection(tools, true) ?? "");
    assert.match(text(["Bash", BROWSER_TOOL_NAME]), /Use it without being asked/u);
    assert.doesNotMatch(text(["Bash", "mcp__node_repl__js"]), /app's own browser/u);
  });
});

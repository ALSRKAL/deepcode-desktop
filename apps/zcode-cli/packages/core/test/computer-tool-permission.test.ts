import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PermissionRuleset } from "@zcode/contracts";
import { COMPUTER_TOOL_NAME } from "@zcode/shared/computer-tool";
import { buildSessionGuidanceSection } from "../src/context/dynamic-sections.js";
import { resolveComputerToolRulePolicy } from "../src/permission/computer-tool-policy.js";
import { PermissionService } from "../src/permission/service.js";
import {
  getApprovedComputerApps,
  recordComputerAppApproval,
} from "../src/repl/computer-approval-state.js";

const service = new PermissionService();

function decide(
  input: Record<string, unknown>,
  options: {
    approved?: string[];
    mode?: "build" | "plan" | "edit";
    tool?: string;
    rules?: PermissionRuleset;
  } = {},
) {
  const toolName = options.tool ?? COMPUTER_TOOL_NAME;
  return service.checkPermission(
    {
      toolName,
      input,
      riskLevel: "medium",
      mode: options.mode ?? "build",
      planEnabled: options.mode === "plan",
      workingDirectory: "/home/user/shop",
      approvedComputerApps: new Set(options.approved ?? []),
    },
    { sideEffectScope: "system", needsApproval: true },
    options.rules,
    toolName === COMPUTER_TOOL_NAME ? resolveComputerToolRulePolicy(input) : undefined,
  ).decision;
}

const rules = (behavior: "allow" | "ask" | "deny", ruleContent?: string): PermissionRuleset =>
  ({
    version: 1,
    [behavior]: [{ toolName: COMPUTER_TOOL_NAME, ...(ruleContent ? { ruleContent } : {}) }],
  }) as PermissionRuleset;

describe("computer approvals", () => {
  it("asks before the first use of an app in every mode, even only to look", () => {
    for (const mode of ["build", "edit", "plan"] as const) {
      for (const action of ["open", "read", "screenshot", "click", "type"]) {
        assert.equal(decide({ action, app: "Calculator" }, { mode }), "ask", `${mode} ${action}`);
      }
    }
  });

  it("does not ask again for an app the user allowed, and only for that app", () => {
    const approved = ["calculator"];
    assert.equal(decide({ action: "click", app: " CALCULATOR " }, { approved }), "allow");
    assert.equal(decide({ action: "click", app: "Mail" }, { approved }), "ask");
  });

  it("does not ask for calls that cannot touch an app", () => {
    assert.equal(decide({ action: "apps" }), "allow");
    assert.equal(decide({ action: "click", target: "Save" }), "allow");
  });

  it("keeps the user's own rules above everything", () => {
    const approved = ["calculator"];
    const input = { action: "click", app: "Calculator" };
    assert.equal(decide(input, { approved, rules: rules("deny", "calculator") }), "deny");
    assert.equal(decide(input, { approved, rules: rules("deny") }), "deny");
    assert.equal(decide(input, { rules: rules("allow", "calculator") }), "allow");
    assert.equal(decide({ ...input, app: "Mail" }, { rules: rules("allow", "calculator") }), "ask");
  });

  it("saves a permanent rule for that app only", () => {
    const policy = resolveComputerToolRulePolicy({ action: "open", app: "Text  Editor" });
    assert.deepEqual(policy.suggestedPermissionUpdates, [
      {
        behavior: "allow",
        rules: [{ toolName: COMPUTER_TOOL_NAME, ruleContent: "text editor" }],
        type: "addRules",
      },
    ]);
    assert.equal(resolveComputerToolRulePolicy({ action: "apps" }).optionsPolicy, "no-always-allow");
  });

  it("does not widen approvals of other tools", () => {
    assert.equal(
      decide({ action: "apps" }, { tool: "mcp__other__computer", approved: ["calculator"] }),
      "ask",
    );
  });

  it("remembers approvals per conversation", () => {
    recordComputerAppApproval("s1", COMPUTER_TOOL_NAME, { action: "open", app: "Calculator" });
    recordComputerAppApproval("s1", "mcp__other__computer", { action: "open", app: "Mail" });
    assert.deepEqual([...(getApprovedComputerApps("s1") ?? [])], ["calculator"]);
    assert.equal(getApprovedComputerApps("s2"), undefined);
  });
});

describe("computer guidance", () => {
  it("is present only when the tool is", () => {
    const text = JSON.stringify(buildSessionGuidanceSection([COMPUTER_TOOL_NAME]));
    assert.ok(text.includes(COMPUTER_TOOL_NAME));
    assert.equal(buildSessionGuidanceSection([]), null);
  });
});

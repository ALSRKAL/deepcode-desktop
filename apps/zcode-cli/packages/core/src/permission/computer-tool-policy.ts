import type { PermissionRuleValue } from "@zcode/contracts";
import { COMPUTER_TOOL_NAME, computerToolApp } from "@zcode/shared/computer-tool";
import type { ToolPermissionRulePolicy } from "../tool/types.js";
import type { PermissionContext } from "./service.js";

export function isComputerToolContext(context: PermissionContext): boolean {
  return context.toolName === COMPUTER_TOOL_NAME;
}

/** 不涉及任何应用的调用，或用户在本会话已同意过的应用。 */
export function isPreapprovedComputerToolCall(context: PermissionContext): boolean {
  if (!isComputerToolContext(context)) return false;
  const app = computerToolApp(context.input);
  return app === undefined || context.approvedComputerApps?.has(app) === true;
}

/** 保存的规则按应用生效；通用规则会把「总是允许计算器」变成放行所有应用。 */
export function resolveComputerToolRulePolicy(input: unknown): ToolPermissionRulePolicy {
  const app = computerToolApp(input);
  return {
    evaluateRules: (_behavior, rules: readonly PermissionRuleValue[]) =>
      rules.some((rule) => !rule.ruleContent || (app !== undefined && rule.ruleContent === app)),
    suggestedPermissionUpdates: app
      ? [
          {
            behavior: "allow",
            rules: [{ toolName: COMPUTER_TOOL_NAME, ruleContent: app }],
            type: "addRules",
          },
        ]
      : [],
    ...(app ? {} : { optionsPolicy: "no-always-allow" as const }),
  };
}

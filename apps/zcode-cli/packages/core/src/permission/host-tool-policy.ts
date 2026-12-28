import { isBrowserToolContext, isPreapprovedBrowserToolCall } from "./browser-tool-policy.js";
import { isComputerToolContext, isPreapprovedComputerToolCall } from "./computer-tool-policy.js";
import type { PermissionContext } from "./service.js";

/** 宿主自带、会在用户眼前操作页面或应用的工具。 */
export function isInteractiveHostToolContext(context: PermissionContext): boolean {
  return isBrowserToolContext(context) || isComputerToolContext(context);
}

/** 不需要再次询问用户的浏览器或桌面步骤。 */
export function preapproveHostToolCall(
  context: PermissionContext,
): { reason: string; ruleId: string } | undefined {
  if (isPreapprovedBrowserToolCall(context)) {
    return {
      reason: "Local pages and looking at an open page do not need approval",
      ruleId: "tool.browser.preapproved",
    };
  }
  if (isPreapprovedComputerToolCall(context)) {
    return {
      reason: "The user already allowed this app in this conversation",
      ruleId: "tool.computer.preapproved",
    };
  }
  return undefined;
}

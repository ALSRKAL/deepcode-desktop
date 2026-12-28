import type { PermissionRuleValue } from "@zcode/contracts";
import {
  BROWSER_TOOL_NAME,
  isFreeBrowserToolCall,
  parseBrowserToolInput,
  parseBrowserToolLocation,
} from "@zcode/shared/browser-tool";
import type { ToolPermissionRulePolicy } from "../tool/types.js";
import type { PermissionContext } from "./service.js";

export function isBrowserToolContext(context: PermissionContext): boolean {
  return context.toolName === BROWSER_TOOL_NAME;
}

/** 本机页面，或只是查看已经打开的页面：不打断用户。 */
export function isPreapprovedBrowserToolCall(context: PermissionContext): boolean {
  return (
    isBrowserToolContext(context) &&
    isFreeBrowserToolCall({
      arguments: context.input,
      pageUrl: context.browserPageUrl,
      workspacePath: context.workingDirectory,
    })
  );
}

/** 这次调用作用于哪个网站；`open` 看目标地址，其余看当前页面。未知时返回 undefined。 */
export function browserToolSite(input: unknown, pageUrl: string | undefined): string | undefined {
  const call = parseBrowserToolInput(input);
  if (!call) return undefined;
  if (call.action !== "open") return hostname(pageUrl);
  const location = call.url ? parseBrowserToolLocation(call.url) : null;
  return location?.kind === "url" ? hostname(location.url) : undefined;
}

/**
 * 保存的规则按网站生效。通用规则取输入里的 url 或整个工具：前者只认一个完整地址，后者会让
 * 「在 example.com 上总是允许」变成所有网站都不再询问。
 */
export function resolveBrowserToolRulePolicy(
  input: unknown,
  pageUrl: string | undefined,
): ToolPermissionRulePolicy {
  const site = browserToolSite(input, pageUrl);
  return {
    evaluateRules: (_behavior, rules: readonly PermissionRuleValue[]) =>
      rules.some(
        (rule) => !rule.ruleContent || (site !== undefined && rule.ruleContent === site),
      ),
    suggestedPermissionUpdates: site
      ? [
          {
            behavior: "allow",
            rules: [{ toolName: BROWSER_TOOL_NAME, ruleContent: site }],
            type: "addRules",
          },
        ]
      : [],
    // 没有网站就没有可保存的范围；空建议会被协议层补成「整个浏览器工具永久放行」。
    ...(site ? {} : { optionsPolicy: "no-always-allow" as const }),
  };
}

function hostname(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).hostname.toLowerCase() || undefined;
  } catch {
    return undefined;
  }
}

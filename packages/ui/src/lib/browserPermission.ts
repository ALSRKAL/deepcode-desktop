import type { ZCodePermissionOption } from "@zcode/shared";
import { BROWSER_TOOL_NAME } from "@zcode/shared/browser-tool";
import { formatBrowserLocation } from "@/lib/nodeReplToolDisplay.js";

const NODE_REPL_SCRIPT_TOOL_NAME = "mcp__node_repl__js";

export interface BrowserPermissionPresentation {
  kind: "browser" | "script";
  site?: string;
  /** 模型用用户的语言写的这一步的说明。 */
  title?: string;
}

/** 「总是允许」保存的网站；不是按网站生效的浏览器规则时返回 undefined。 */
export function readBrowserPermissionSite(
  option: Pick<ZCodePermissionOption, "response">,
): string | undefined {
  for (const update of option.response?.permissionUpdates ?? []) {
    if (update.type !== "addRules" || update.behavior !== "allow") continue;
    for (const rule of update.rules) {
      if (rule.toolName === BROWSER_TOOL_NAME && rule.ruleContent) return rule.ruleContent;
    }
  }
  return undefined;
}

/** 浏览器和脚本步骤的审批文案；用户不该看到 `mcp__node_repl__js` 这样的内部名称。 */
export function describeBrowserPermission(input: {
  toolName: string | null;
  arguments: unknown;
  options: readonly Pick<ZCodePermissionOption, "response">[];
}): BrowserPermissionPresentation | null {
  const args =
    typeof input.arguments === "object" && input.arguments !== null
      ? (input.arguments as { title?: unknown; url?: unknown })
      : {};
  const title = typeof args.title === "string" ? args.title.trim() || undefined : undefined;
  if (input.toolName === NODE_REPL_SCRIPT_TOOL_NAME) return { kind: "script", title };
  if (input.toolName !== BROWSER_TOOL_NAME) return null;
  // 点击、输入等步骤的参数里没有网址；它们作用的网站由 Agent 写在可保存的规则里。
  const site =
    formatBrowserLocation(typeof args.url === "string" ? args.url : undefined) ??
    input.options.map(readBrowserPermissionSite).find((value) => value !== undefined);
  return { kind: "browser", ...(site ? { site } : {}), title };
}

import { COMPUTER_TOOL_NAME, computerToolApp } from "@zcode/shared/computer-tool";

/**
 * 每个会话里用户已同意操作的应用。
 *
 * 操作一个应用要十几步，逐步询问等于不可用；只在用户亲自同意后写入，因此完全访问模式下
 * 自动放行的调用不会变成之后的授权。进程结束即失效；要长期放行，用户可选「总是允许」。
 */
const MAX_SESSIONS = 500;
const approvedApps = new Map<string, Set<string>>();

export function getApprovedComputerApps(sessionId: string): ReadonlySet<string> | undefined {
  return approvedApps.get(sessionId);
}

export function recordComputerAppApproval(
  sessionId: string,
  toolName: string,
  input: unknown,
): void {
  if (toolName !== COMPUTER_TOOL_NAME) return;
  const app = computerToolApp(input);
  if (!app) return;
  const apps = approvedApps.get(sessionId) ?? new Set<string>();
  apps.add(app);
  approvedApps.delete(sessionId);
  approvedApps.set(sessionId, apps);
  if (approvedApps.size > MAX_SESSIONS) {
    const oldest = approvedApps.keys().next().value;
    if (oldest !== undefined) approvedApps.delete(oldest);
  }
}

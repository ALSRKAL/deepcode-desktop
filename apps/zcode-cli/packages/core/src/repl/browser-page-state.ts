/**
 * 每个会话的浏览器当前停在哪个地址，来自宿主最近一次浏览器结果。
 *
 * 权限判断靠它区分「用户自己的本机页面」和外部网站，所以只在工具返回时写入、在浏览器调用
 * 发出前清空：并发或失败的调用只会让页面变成"未知"（需要确认），不会让旧的本机地址继续放行。
 */
const MAX_SESSIONS = 500;
const pageUrls = new Map<string, string>();

export function getBrowserPageUrl(sessionId: string): string | undefined {
  return pageUrls.get(sessionId);
}

export function forgetBrowserPageUrl(sessionId: string): void {
  pageUrls.delete(sessionId);
}

export function recordBrowserPageUrl(sessionId: string, resultMeta: unknown): void {
  const meta = asRecord(resultMeta);
  if (meta?.["zcode/browserUse"] !== true) return;
  const url = asRecord(meta.browser_use)?.url;
  pageUrls.delete(sessionId);
  if (typeof url !== "string" || !url) return;
  pageUrls.set(sessionId, url);
  if (pageUrls.size > MAX_SESSIONS) {
    const oldest = pageUrls.keys().next().value;
    if (oldest !== undefined) pageUrls.delete(oldest);
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

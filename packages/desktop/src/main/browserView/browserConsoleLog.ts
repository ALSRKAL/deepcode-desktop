import type { BrowserConsoleMessage } from "@zcode/shared";

const MAX_MESSAGES = 50;
const MAX_TEXT_LENGTH = 600;

interface ConsoleEmitter {
  on?(event: string, listener: (...args: unknown[]) => void): unknown;
  removeListener?(event: string, listener: (...args: unknown[]) => void): unknown;
}

/**
 * 每个浏览器 tab 的控制台错误与警告。只保留当前页面的内容：主 frame 真正换页时清空，
 * 否则模型修好问题并重新加载后仍会看到旧错误，误以为没有修好。
 */
export class BrowserConsoleLog {
  private messages: BrowserConsoleMessage[] = [];

  list(): BrowserConsoleMessage[] {
    return this.messages.map((message) => ({ ...message }));
  }

  /** 绑定到一个 guest；返回的函数用于换代或关闭时解绑。 */
  attach(guest: ConsoleEmitter): () => void {
    const onMessage = (...args: unknown[]): void => {
      const message = readConsoleMessage(args);
      if (!message) return;
      const last = this.messages.at(-1);
      // React/Vite 会在同一帧重复打印同一条错误；重复内容只占模型上下文。
      if (last && last.level === message.level && last.text === message.text) return;
      this.messages.push(message);
      if (this.messages.length > MAX_MESSAGES) this.messages.shift();
    };
    const onNavigation = (...args: unknown[]): void => {
      if (isNewMainFrameDocument(args)) this.messages = [];
    };
    guest.on?.("console-message", onMessage);
    guest.on?.("did-start-navigation", onNavigation);
    return () => {
      guest.removeListener?.("console-message", onMessage);
      guest.removeListener?.("did-start-navigation", onNavigation);
    };
  }
}

function readConsoleMessage(args: readonly unknown[]): BrowserConsoleMessage | null {
  // Electron 35+ 把字段放在事件对象上；旧签名是 (event, level, message, line, sourceId)。
  const event = (args[0] ?? {}) as {
    level?: unknown;
    message?: unknown;
    lineNumber?: unknown;
    sourceId?: unknown;
  };
  const rawLevel = event.level ?? args[1];
  const level =
    rawLevel === "error" || rawLevel === 3
      ? "error"
      : rawLevel === "warning" || rawLevel === 2
        ? "warning"
        : null;
  const text = event.message ?? args[2];
  if (!level || typeof text !== "string" || !text.trim()) return null;
  // Electron 在开发态给每个页面注入的 CSP 提示与用户页面无关。
  if (text.includes("Electron Security Warning")) return null;
  const line = event.lineNumber ?? args[3];
  const source = event.sourceId ?? args[4];
  return {
    level,
    text: text.length > MAX_TEXT_LENGTH ? `${text.slice(0, MAX_TEXT_LENGTH)}…` : text,
    ...(typeof source === "string" && source
      ? { source: typeof line === "number" && line > 0 ? `${source}:${line}` : source }
      : {}),
  };
}

function isNewMainFrameDocument(args: readonly unknown[]): boolean {
  const event = (args[0] ?? {}) as { isMainFrame?: unknown; isSameDocument?: unknown };
  const isMainFrame = event.isMainFrame ?? args[3];
  const isSameDocument = event.isSameDocument ?? args[2];
  return isMainFrame === true && isSameDocument !== true;
}

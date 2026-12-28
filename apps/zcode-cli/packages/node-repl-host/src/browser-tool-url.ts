import { connect } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { isLocalBrowserPageUrl, parseBrowserToolLocation } from "@zcode/shared/browser-tool";
import type { ProjectFileSites } from "./project-file-site.js";

const LOCAL_SERVER_WAIT_MS = 15_000;

/**
 * 把 `open` 的地址变成真正可以访问的 http 地址。必须在宿主主线程执行：
 * 项目文件的预览服务器要活得比一次调用久。
 */
export async function resolveBrowserToolUrl(input: {
  raw: string | undefined;
  workspacePath: string | undefined;
  /** 项目在另一台机器上：这里的 localhost 和磁盘都不是浏览器所在的那台。 */
  remote: boolean;
  sites: ProjectFileSites;
  signal: AbortSignal;
  localServerWaitMs?: number;
}): Promise<string> {
  if (!input.raw) throw new Error('Action "open" needs a url.');
  const location = parseBrowserToolLocation(input.raw);
  if (!location) {
    throw new Error(
      `"${input.raw}" is not something the browser can open. Give an http(s) address such as http://localhost:3000, or the path of an HTML file in the project.`,
    );
  }
  if (location.kind === "file") {
    if (!input.workspacePath) {
      throw new Error("This session has no project folder to open files from.");
    }
    if (input.remote) {
      throw new Error(
        "Files of a remote project cannot be opened directly. Start a web server for them and open its address.",
      );
    }
    return await input.sites.urlFor(location.path, input.workspacePath);
  }
  if (!input.remote && isLocalBrowserPageUrl(location.url)) {
    await waitForLocalServer(
      new URL(location.url),
      input.signal,
      input.localServerWaitMs ?? LOCAL_SERVER_WAIT_MS,
    );
  }
  return location.url;
}

/** 开发服务器常在打印地址前后几秒才开始监听；先等它，避免停在浏览器的错误页。 */
async function waitForLocalServer(url: URL, signal: AbortSignal, waitMs: number): Promise<void> {
  const port = Number(url.port) || (url.protocol === "https:" ? 443 : 80);
  const host = url.hostname.endsWith(".localhost")
    ? "localhost"
    : url.hostname.replace(/^\[|\]$/gu, "");
  const deadline = Date.now() + waitMs;
  for (;;) {
    signal.throwIfAborted();
    if (await canConnect(host, port)) return;
    if (Date.now() >= deadline) {
      throw new Error(
        `Nothing is running at ${url.host}. Start the project's dev server in the background, read its output for the real address, then open that address.`,
      );
    }
    await delay(300, undefined, { signal });
  }
}

function canConnect(host: string, port: number): Promise<boolean> {
  return new Promise((resolveConnect) => {
    // localhost 可能只在 ::1 或只在 127.0.0.1 上监听，两个地址族都要试。
    const socket = connect({ host, port, autoSelectFamily: true });
    const finish = (connected: boolean): void => {
      socket.destroy();
      resolveConnect(connected);
    };
    socket.setTimeout(1_500, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

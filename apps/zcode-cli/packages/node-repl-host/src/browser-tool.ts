import { setTimeout as delay } from "node:timers/promises";
import { BrowserTabs, selectDefaultBrowser, type Tab } from "@zcode/core/browser-client";
import {
  isActingBrowserToolCall,
  isLocalBrowserPageUrl,
  type BrowserToolInput,
} from "@zcode/shared/browser-tool";
import {
  CENTER_OF_ELEMENT,
  currentUrl,
  describe,
  SCROLL_PAGE,
  settle,
  waitForContent,
  type BrowserToolOutput,
} from "./browser-tool-page.js";
import { locate } from "./browser-tool-target.js";
import type { NodeReplBrowserRuntimeBridge } from "./runtime-bridge.js";

const TEXT_WAIT_MS = 10_000;
const ACTION_TIMEOUT_MS = 10_000;
const DIALOG_POLL_MS = 300;
const SLOW_LOAD_WAIT_MS = 15_000;
const VIEWPORTS = {
  mobile: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  desktop: { width: 1280, height: 720 },
} as const;

/** 执行一个浏览器动作，并返回模型下一步需要的页面事实。`url` 已由 resolveBrowserToolUrl 解析。 */
export async function runBrowserToolAction(
  input: BrowserToolInput,
  bridge: Pick<NodeReplBrowserRuntimeBridge, "execute" | "list">,
  /** 这个会话最近一次结果里的页面地址，也就是权限判断所依据的页面。 */
  lastSeenUrl?: string,
): Promise<BrowserToolOutput> {
  const info = selectDefaultBrowser(await bridge.list());
  if (!info) throw new Error("The in-app browser is not available in this session.");
  const tabs = new BrowserTabs((command) => bridge.execute(info.id, info.generation, command));

  if (input.action === "open") {
    await openPage(tabs, input.url!);
    return await describe(tabs, "Opened the page.");
  }

  const tab = await tabs.selected();
  if (!tab) {
    throw new Error('No page is open in the browser. Use action "open" with a url first.');
  }
  if (isActingBrowserToolCall(input)) {
    // 用户可能在两次调用之间自己换了页面。权限是按上次看到的网站判断的，
    // 换了网站就必须先重新看一眼，不能把"本机页面免确认"带到别的网站上。
    const url = await currentUrl(tabs, tab);
    if (!isSameSite(url, lastSeenUrl)) {
      const page = await describe(tabs, "Nothing was done, because the page is not the one you last saw.");
      throw new Error(page.text);
    }
  }

  switch (input.action) {
    case "read":
      return await describe(tabs, "This is the page now.");
    case "click": {
      const locator = await locate(tabs, tab, input);
      await act(tabs, tab, () => locator.click({ timeoutMs: ACTION_TIMEOUT_MS }));
      await settle(tab);
      return await describe(tabs, "Clicked.");
    }
    case "hover": {
      const locator = await locate(tabs, tab, input);
      const point = await locator.evaluate<{ x: number; y: number }>(CENTER_OF_ELEMENT);
      await act(tabs, tab, () => tab.hover(point));
      await settle(tab);
      return await describe(tabs, "Hovered.");
    }
    case "type": {
      const text = input.text;
      if (text === undefined) throw new Error('Action "type" needs text.');
      const locator = await locate(tabs, tab, input, "editable");
      await act(tabs, tab, async () => {
        await locator.fill(text, { timeoutMs: ACTION_TIMEOUT_MS });
        if (input.submit) await locator.press("Enter", { timeoutMs: ACTION_TIMEOUT_MS });
      });
      await settle(tab);
      return await describe(tabs, input.submit ? "Typed and submitted." : "Typed.");
    }
    case "select": {
      const label = input.text;
      if (!label) throw new Error('Action "select" needs the option\'s visible text as text.');
      const locator = await locate(tabs, tab, input, "editable");
      await act(tabs, tab, () => locator.selectOption({ label }, { timeoutMs: ACTION_TIMEOUT_MS }));
      await settle(tab);
      return await describe(tabs, "Selected.");
    }
    case "press": {
      const key = input.key;
      if (!key) throw new Error('Action "press" needs a key, for example "Enter".');
      const locator = input.target ? await locate(tabs, tab, input) : undefined;
      await act(tabs, tab, () =>
        locator
          ? locator.press(key, { timeoutMs: ACTION_TIMEOUT_MS })
          : tab.cua.keypress({ keys: key.split("+").filter(Boolean) }),
      );
      await settle(tab);
      return await describe(tabs, "Pressed.");
    }
    case "scroll":
      if (input.target) await (await locate(tabs, tab, input)).evaluate(CENTER_OF_ELEMENT);
      else await tab.playwright.evaluate(SCROLL_PAGE, input.direction ?? "down");
      await settle(tab);
      return await describe(tabs, "Scrolled.");
    case "wait": {
      if (!input.text) throw new Error('Action "wait" needs the text to wait for.');
      const text = tab.playwright.getByText(input.text).first();
      const deadline = Date.now() + TEXT_WAIT_MS;
      while (!(await text.isVisible().catch(() => false))) {
        if (Date.now() >= deadline) {
          const page = await describe(tabs, "The page now:");
          throw new Error(`"${input.text}" did not appear within 10 seconds.\n\n${page.text}`);
        }
        await delay(250);
      }
      return await describe(tabs, "The text is on the page.");
    }
    case "screenshot": {
      const options = { fullPage: input.full_page === true };
      const image = await tab.screenshot(options).catch((error: unknown) => {
        // 机器繁忙时第一帧可能来不及绘制；画面稍后就绪，再拍一次即可。
        if (!isTimeout(error)) throw error;
        return tab.screenshot(options);
      });
      return { ...(await describe(tabs, "Took a screenshot. The user sees it too.")), image };
    }
    case "resize": {
      const size =
        input.width && input.height
          ? { width: input.width, height: input.height }
          : VIEWPORTS[input.size ?? "desktop"];
      await tab.setViewportSize(size);
      await settle(tab);
      return await describe(tabs, `The page is now ${size.width}×${size.height}.`);
    }
    case "back":
    case "reload":
      await allowSlowLoad(tab, input.action === "back" ? tab.back() : tab.reload());
      await settle(tab);
      await waitForContent(tab);
      return await describe(tabs, input.action === "back" ? "Went back." : "Reloaded.");
    case "dialog":
      if (!(await tab.getDialog())) throw new Error("The page has no open dialog.");
      await tab.handleDialog(input.accept !== false, input.text);
      await settle(tab);
      return await describe(tabs, "Answered the dialog.");
    case "close":
      await tab.close();
      return { text: "Closed the page." };
  }
}

function isSameSite(current: string, lastSeen: string | undefined): boolean {
  if (!lastSeen) return false;
  if (isLocalBrowserPageUrl(current)) return isLocalBrowserPageUrl(lastSeen);
  try {
    return new URL(current).hostname === new URL(lastSeen).hostname;
  } catch {
    return false;
  }
}

/**
 * 页面进程偶尔会在加载途中崩溃（内存紧张时更常见），宿主随后换上一个停在 about:blank 的新页面。
 * 只看 goto 是否成功会把空白页报成"已打开"，因此核对实际地址，并在新 tab 里重试一次。
 */
async function openPage(tabs: BrowserTabs, url: string): Promise<void> {
  // 复用同站 tab：每次 open 都新开会让侧栏堆满标签页；复用失败时退回新 tab。
  let tab = (await tabs.reuse(url).catch(() => undefined)) ?? (await tabs.new());
  for (let attempt = 0; ; attempt += 1) {
    let failure: unknown;
    try {
      await allowSlowLoad(tab, tab.goto(url));
      await settle(tab);
      // 页面一加载就弹窗时脚本被挂起；弹窗本身说明页面已经打开。
      if (await tab.getDialog().catch(() => null)) return;
      const state = await tab.getState();
      if (state.url && state.url !== "about:blank") {
        await waitForContent(tab);
        return;
      }
    } catch (error) {
      if (!isInterruptedPageLoad(error)) throw error;
      failure = error;
    }
    if (attempt > 0) {
      throw failure ?? new Error(`The page at ${url} did not load: the browser stayed blank.`);
    }
    await tab.close().catch(() => undefined);
    tab = await tabs.new();
  }
}

/**
 * 导航超时只表示页面还没加载完，浏览器仍在继续加载（慢机器、大图片、首次编译的开发服务器）。
 * 直接报错会让模型以为打不开，因此再等它显示出真实地址；仍是空白页时由调用方处理。
 */
async function allowSlowLoad(tab: Tab, load: Promise<unknown>): Promise<void> {
  try {
    await load;
  } catch (error) {
    if (!isTimeout(error)) throw error;
    const deadline = Date.now() + SLOW_LOAD_WAIT_MS;
    while (Date.now() < deadline) {
      const url = (await tab.getState().catch(() => undefined))?.url;
      if (url && url !== "about:blank") return;
      await delay(DIALOG_POLL_MS);
    }
  }
}

function isTimeout(error: unknown): boolean {
  return /timed out/iu.test(error instanceof Error ? error.message : String(error));
}

/** 页面本身被中断；连接被拒、域名不存在等真实网络错误不在此列，应原样告诉模型。 */
function isInterruptedPageLoad(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /request cancelled|ERR_FAILED\b|crashed|destroyed|detached/iu.test(message);
}

/** 动作触发 alert/confirm 后，页面在弹窗关闭前不会再响应；一出现弹窗就结束，不等动作超时。 */
async function untilDialog(tab: Tab, isDone: () => boolean): Promise<void> {
  while (!isDone()) {
    await delay(DIALOG_POLL_MS);
    if (await tab.getDialog().catch(() => null)) return;
  }
}

/** 动作失败时附上当前页面，让模型换目标而不是原样重试。 */
async function act(tabs: BrowserTabs, tab: Tab, run: () => Promise<unknown>): Promise<void> {
  let done = false;
  const action = run().finally(() => {
    done = true;
  });
  try {
    await Promise.race([action, untilDialog(tab, () => done).then(() => done ? action : undefined)]);
    // 弹窗先出现时动作仍在等待；它随弹窗关闭而结束，结果已不重要。
    action.catch(() => undefined);
  } catch (error) {
    // 点击触发 alert/confirm 时动作本身会超时，但其实已经成功。
    const current = await tabs.selected();
    if (current && (await current.getDialog().catch(() => null))) return;
    const reason = (error instanceof Error ? error.message : String(error)).split("\n")[0];
    const page = await describe(tabs, "The page now:").catch(() => ({ text: "" }));
    throw new Error(`The page did not accept this step: ${reason}\n\n${page.text}`.trim());
  }
}

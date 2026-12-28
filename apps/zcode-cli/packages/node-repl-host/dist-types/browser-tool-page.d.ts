import type { BrowserTabs, Tab } from "@zcode/core/browser-client";
export interface BrowserToolOutput {
    text: string;
    image?: Uint8Array;
}
/** 以下脚本用字符串而非函数：打包器会给函数体注入页面里不存在的 helper。 */
export declare const CENTER_OF_ELEMENT = "(() => {\n  element.scrollIntoView({ block: \"center\", inline: \"nearest\", behavior: \"instant\" });\n  const box = element.getBoundingClientRect();\n  return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) };\n})()";
export declare const SCROLL_PAGE = "(() => {\n  let page = document.scrollingElement || document.documentElement;\n  if (page.scrollHeight <= page.clientHeight + 1) {\n    // Apps often keep the document fixed and scroll an inner panel.\n    const area = (item) => item.clientWidth * item.clientHeight;\n    const panels = [...document.querySelectorAll(\"body *\")].filter((item) =>\n      item.scrollHeight > item.clientHeight + 1 &&\n      /auto|scroll/.test(getComputedStyle(item).overflowY));\n    page = panels.sort((a, b) => area(b) - area(a))[0] || page;\n  }\n  const step = Math.round(page.clientHeight * 0.85);\n  const top = arg === \"top\" ? 0 : arg === \"bottom\" ? page.scrollHeight\n    : page.scrollTop + (arg === \"up\" ? -step : step);\n  page.scrollTo({ top, behavior: \"instant\" });\n})()";
export declare function settle(tab: Tab): Promise<void>;
/** 单页应用在 load 之后才渲染；等到页面有内容，否则模型会把加载中误报成白屏。 */
export declare function waitForContent(tab: Tab): Promise<void>;
export declare function currentUrl(tabs: BrowserTabs, tab: Tab): Promise<string>;
/**
 * 每个动作之后的页面事实。始终是文字：很多模型不支持图片，只有截图会让它们"看不见"却照样声称检查过。
 */
export declare function describe(tabs: BrowserTabs, outcome: string): Promise<BrowserToolOutput>;
//# sourceMappingURL=browser-tool-page.d.ts.map
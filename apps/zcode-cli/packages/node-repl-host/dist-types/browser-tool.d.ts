import { type BrowserToolInput } from "@zcode/shared/browser-tool";
import { type BrowserToolOutput } from "./browser-tool-page.js";
import type { NodeReplBrowserRuntimeBridge } from "./runtime-bridge.js";
/** 执行一个浏览器动作，并返回模型下一步需要的页面事实。`url` 已由 resolveBrowserToolUrl 解析。 */
export declare function runBrowserToolAction(input: BrowserToolInput, bridge: Pick<NodeReplBrowserRuntimeBridge, "execute" | "list">, 
/** 这个会话最近一次结果里的页面地址，也就是权限判断所依据的页面。 */
lastSeenUrl?: string): Promise<BrowserToolOutput>;
//# sourceMappingURL=browser-tool.d.ts.map
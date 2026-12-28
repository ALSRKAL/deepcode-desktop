import type { McpToolDescriptor } from "@zcode/contracts";
import { BROWSER_TOOL_SHORT_NAME } from "@zcode/shared/browser-tool";
import { COMPUTER_TOOL_SHORT_NAME } from "@zcode/shared/computer-tool";

/**
 * 宿主 node_repl 的三个工具。`browser` 与 `computer` 只执行宿主自己的固定动作，不运行模型写的代码；
 * 三者的结果同源（截图落盘、压缩、文本预算），走同一条结果链路。
 */
export function classifyHostTool(descriptor: McpToolDescriptor) {
  const isHost = descriptor.serverName === "node_repl";
  const isHostNodeReplExecution = isHost && descriptor.toolName === "js";
  const isHostBrowserTool = isHost && descriptor.toolName === BROWSER_TOOL_SHORT_NAME;
  const isHostComputerTool = isHost && descriptor.toolName === COMPUTER_TOOL_SHORT_NAME;
  return {
    isHostBrowserTool,
    isHostComputerTool,
    isHostNodeReplExecution,
    isHostNodeReplTool: isHostNodeReplExecution || isHostBrowserTool || isHostComputerTool,
    /** 可能让内置浏览器换页的工具：调用后要重新登记当前网址。 */
    mayMoveBrowser: isHostNodeReplExecution || isHostBrowserTool,
  };
}

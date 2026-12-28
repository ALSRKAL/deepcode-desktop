/** Agent 请求用户打开一个被关闭的内置工具；界面按工具 id 显示自己的文案。 */
export const TURN_ON_TOOL_NAME = "TurnOnTool";

export const SWITCHABLE_TOOL_IDS = [
  "browser-use",
  "computer-use",
  "pdf",
  "documents",
  "spreadsheets",
  "presentations",
  "visualize",
  "android-emulator",
  "ios-simulator",
] as const;

export type SwitchableToolId = (typeof SWITCHABLE_TOOL_IDS)[number];

export function isSwitchableToolId(value: unknown): value is SwitchableToolId {
  return (SWITCHABLE_TOOL_IDS as readonly unknown[]).includes(value);
}

import type { SwitchedOffTool } from "@zcode/contracts";
import type { SwitchableToolId } from "@zcode/shared";

interface SwitchableTool {
  /** 模型据此判断请求是否真的需要这个工具。 */
  whenToUse: string;
  platforms?: readonly NodeJS.Platform[];
}

/** 会话里可以请用户打开的内置工具；不含需要先配置服务的 Image Search。 */
const SWITCHABLE_TOOLS: Record<SwitchableToolId, SwitchableTool> = {
  "browser-use": {
    whenToUse:
      "a real web browser. Needed to search the internet, find current information (news, prices, versions, documentation you do not have a link for), read pages that need JavaScript or a sign-in, and open, click through and check a website or the user's own local site.",
  },
  "computer-use": {
    whenToUse:
      "controls the desktop apps on this computer (mouse, keyboard, reading windows). Needed when the user asks you to do something inside an app that is not a web page and has no command line or file you can use instead.",
    platforms: ["darwin", "linux", "win32"],
  },
  pdf: {
    whenToUse: "creates, reads, searches and shows PDF files.",
  },
  documents: {
    whenToUse: "creates, edits, reviews and shows Word documents (.docx).",
  },
  spreadsheets: {
    whenToUse: "creates, edits, analyses and shows Excel workbooks (.xlsx).",
  },
  presentations: {
    whenToUse: "creates, edits and shows PowerPoint slides (.pptx).",
  },
  visualize: {
    whenToUse:
      "shows interactive charts, explanations and design previews inside the conversation.",
  },
  "android-emulator": {
    whenToUse:
      "runs an Android emulator: build, install, start and check an Android app, with taps and screenshots.",
  },
  "ios-simulator": {
    whenToUse:
      "runs the iOS simulator: build, install, start and check an iPhone or iPad app, with taps and screenshots.",
    platforms: ["darwin"],
  },
};

export function listSwitchedOffTools(input: {
  isOff: (id: SwitchableToolId) => boolean;
  platform: NodeJS.Platform | string;
}): SwitchedOffTool[] {
  return (Object.entries(SWITCHABLE_TOOLS) as [SwitchableToolId, SwitchableTool][])
    .filter(([, tool]) => !tool.platforms || tool.platforms.includes(input.platform as never))
    .filter(([id]) => input.isOff(id))
    .map(([id, { whenToUse }]) => ({ id, whenToUse }));
}

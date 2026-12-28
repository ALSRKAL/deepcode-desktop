import { SWITCHABLE_TOOL_IDS, TURN_ON_TOOL_NAME } from "@zcode/shared";
import { describe, expect, it } from "vitest";
import ar from "@/i18n/locales/ar.js";
import enUS from "@/i18n/locales/en-US.js";
import zhCN from "@/i18n/locales/zh-CN.js";
import { readTurnOnToolRequest } from "@/lib/turnOnTool.js";

describe("turn-on-tool card", () => {
  it("reads which tool and why", () => {
    const input = { tool: "browser-use", reason: " أبحث عن السعر " };
    expect(readTurnOnToolRequest({ kind: TURN_ON_TOOL_NAME, input })).toEqual({
      tool: "browser-use",
      reason: "أبحث عن السعر",
    });
  });

  it("never names a tool it does not know", () => {
    const read = (toolName: string, tool: string) =>
      readTurnOnToolRequest({ toolName, input: { tool } });
    expect(read(TURN_ON_TOOL_NAME, "rm -rf")).toBeNull();
    expect(read("Bash", "pdf")).toBeNull();
  });

  it("has a name and a description for every tool in every language", () => {
    for (const messages of [ar, enUS, zhCN] as Record<string, string>[]) {
      for (const tool of SWITCHABLE_TOOL_IDS) {
        expect(messages[`chat.turnOnTool.${tool}.name`]).toBeTruthy();
        expect(messages[`chat.turnOnTool.${tool}.description`]).toBeTruthy();
      }
    }
  });
});

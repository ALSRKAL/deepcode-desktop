import { ADD_EXTENSION_TOOL_NAME } from "@zcode/shared";
import { describe, expect, it } from "vitest";
import ar from "@/i18n/locales/ar.js";
import enUS from "@/i18n/locales/en-US.js";
import zhCN from "@/i18n/locales/zh-CN.js";
import { readAddExtensionRequest } from "@/lib/addExtension.js";

const read = (input: unknown) => readAddExtensionRequest({ kind: ADD_EXTENSION_TOOL_NAME, input });

describe("add-on card", () => {
  it("shows the whole command with argument borders visible", () => {
    const input = {
      kind: "mcp_server",
      name: "notes",
      reason: " للبحث ",
      command: "npx",
      args: ["-y", "notes", "my folder"],
      needs_values: ["NOTES_KEY"],
    };
    expect(read(input)).toEqual({
      kind: "mcp_server",
      name: "notes",
      reason: "للبحث",
      content: 'npx -y notes "my folder"',
      neededValues: ["NOTES_KEY"],
    });
  });

  it("shows the whole skill text and where it came from", () => {
    const instructions = "x".repeat(5_000);
    const request = read({
      kind: "skill",
      name: "montage",
      description: "Cuts videos",
      instructions,
      source: "https://a.example",
    });
    expect(request?.content).toBe(`Cuts videos\n\n${instructions}`);
    expect(request?.source).toBe("https://a.example");
  });

  it("falls back to the general card when there is nothing to show", () => {
    expect(read({ kind: "mcp_server", name: "notes" })).toBeNull();
    expect(read({ kind: "other", name: "notes", command: "npx" })).toBeNull();
    expect(readAddExtensionRequest({ toolName: "Bash", input: { command: "ls" } })).toBeNull();
  });

  it("has the same messages in every language", () => {
    const keys = (messages: Record<string, string>) =>
      Object.keys(messages)
        .filter((key) => key.startsWith("chat.addExtension."))
        .sort();
    expect(keys(enUS).length).toBeGreaterThan(10);
    expect(keys(ar)).toEqual(keys(enUS));
    expect(keys(zhCN)).toEqual(keys(enUS));
  });
});

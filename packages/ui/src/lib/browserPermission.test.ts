import { BROWSER_TOOL_NAME } from "@zcode/shared/browser-tool";
import { COMPUTER_TOOL_NAME } from "@zcode/shared/computer-tool";
import { describe, expect, it } from "vitest";
import {
  describeBrowserPermission,
  readBrowserPermissionSite,
  readComputerPermissionApp,
} from "./browserPermission.js";
import { buildNodeReplDisplayModel } from "./nodeReplToolDisplay.js";

const allowSite = {
  response: {
    decision: "allow" as const,
    permissionUpdates: [
      {
        type: "addRules" as const,
        behavior: "allow" as const,
        rules: [{ toolName: BROWSER_TOOL_NAME, ruleContent: "shop.example" }],
      },
    ],
  },
};

describe("browser approval text", () => {
  it("names the site and the step, not the internal tool", () => {
    expect(
      describeBrowserPermission({
        toolName: BROWSER_TOOL_NAME,
        arguments: { action: "open", url: "https://example.com/a?token=1", title: " فتح الموقع " },
        options: [],
      }),
    ).toEqual({ kind: "browser", site: "example.com", title: "فتح الموقع" });
  });

  it("finds the site of a click from the rule the agent offers to save", () => {
    expect(readBrowserPermissionSite(allowSite)).toBe("shop.example");
    expect(
      describeBrowserPermission({
        toolName: BROWSER_TOOL_NAME,
        arguments: { action: "click", target: "Buy" },
        options: [{ response: { decision: "allow" } }, allowSite],
      }),
    ).toEqual({ kind: "browser", site: "shop.example", title: undefined });
  });

  it("calls code what it is and leaves other tools alone", () => {
    const script = { arguments: { code: "1", title: "Check" }, options: [] };
    expect(describeBrowserPermission({ ...script, toolName: "mcp__node_repl__js" })).toEqual({
      kind: "script",
      title: "Check",
    });
    expect(describeBrowserPermission({ ...script, toolName: "mcp__github__browser" })).toBeNull();
  });
});

describe("browser steps in the chat", () => {
  const step = (input: object) =>
    buildNodeReplDisplayModel({
      toolId: "t",
      kind: BROWSER_TOOL_NAME,
      title: BROWSER_TOOL_NAME,
      input,
      output: "Opened the page.",
      status: "completed",
    } as never);

  it("shows the step title and where it went", () => {
    expect(
      step({ action: "open", url: "http://localhost:3000/cart", title: "فتح السلة" }),
    ).toMatchObject({
      operation: "browser",
      userTitle: "فتح السلة",
      browserLocation: "localhost:3000",
    });
    expect(step({ action: "open", url: "pages/about.html" }).browserLocation).toBe("about.html");
  });

  it("does not show the internal tool name as a title", () => {
    expect(step({ action: "read" })).toMatchObject({ operation: "browser" });
    expect(step({ action: "read" }).userTitle).toBeUndefined();
  });
});

describe("computer approval text", () => {
  it("names the app and the step, not the internal tool", () => {
    expect(
      describeBrowserPermission({
        toolName: COMPUTER_TOOL_NAME,
        arguments: { action: "open", app: " Calculator ", title: "فتح الحاسبة" },
        options: [],
      }),
    ).toEqual({ kind: "computer", app: "Calculator", title: "فتح الحاسبة" });
  });

  it("reads the app a permanent approval is for, and never mixes it with sites", () => {
    const allowApp = {
      response: {
        decision: "allow" as const,
        permissionUpdates: [
          {
            type: "addRules" as const,
            behavior: "allow" as const,
            rules: [{ toolName: COMPUTER_TOOL_NAME, ruleContent: "calculator" }],
          },
        ],
      },
    };
    expect(readComputerPermissionApp(allowApp)).toBe("calculator");
    expect(readBrowserPermissionSite(allowApp)).toBeUndefined();
    expect(readComputerPermissionApp(allowSite)).toBeUndefined();
  });

  it("shows a computer step as its own kind of card", () => {
    const model = buildNodeReplDisplayModel({
      toolName: COMPUTER_TOOL_NAME,
      input: { action: "click", app: "Calculator", title: "الضغط على 7" },
    } as never);
    expect(model).toMatchObject({ operation: "computer", computerApp: "Calculator" });
  });
});

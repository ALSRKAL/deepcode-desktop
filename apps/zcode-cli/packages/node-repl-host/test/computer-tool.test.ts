import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ComputerUseRuntime } from "@zcode/zcode-cua";
import { parseComputerToolInput, type ComputerToolInput } from "@zcode/shared/computer-tool";
import { createComputerToolCalls, executeComputerTool } from "../src/computer-tool-call.js";
import { toEngineChord } from "../src/computer-tool-keys.js";
import { findElement, findInstalledApp, isOwnWindow } from "../src/computer-tool-target.js";
import { ComputerToolSession } from "../src/computer-tool.js";
import { readableLines, renderContent } from "../src/computer-tool-view.js";

interface FakeWindow {
  pid: number;
  id: number;
  app: string;
  title: string;
  tree?: string;
  elements?: object[];
}

const button = (index: number, label: string, extra: object = {}) => ({
  element_index: index,
  role: "button",
  label,
  actions: ["click"],
  ...extra,
});
const tree = (elements: { element_index: number; label: string }[]) =>
  elements.map((item) => `- [${item.element_index}] button "${item.label}" [actions=[click]]`).join("\n");

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]),
  Buffer.from("IHDR"),
  Buffer.from([0, 0, 1, 0x90, 0, 0, 0, 0xc8]),
  Buffer.alloc(9),
]).toString("base64");

function desktop(windows: FakeWindow[], installed: object[] = []) {
  const calls: { toolName: string; args: Record<string, unknown> }[] = [];
  const effects = new Map<string, () => void>();
  const access = { granted: true };
  let states = 0;
  const runtime = {
    execute: async ({ toolName, arguments: args }: { toolName: string; arguments: never }) => {
      calls.push({ toolName, args });
      const list = (value: unknown) => ({
        content: [{ type: "text", text: JSON.stringify(value) }],
      });
      if (toolName === "list_apps") return list(installed);
      if (toolName === "list_windows") {
        return list(
          windows.map((window, index) => ({
            pid: window.pid,
            window_id: window.id,
            app_name: window.app,
            title: window.title,
            z_index: index,
            bounds: { width: 400, height: 300 },
          })),
        );
      }
      if (toolName === "get_app_state") {
        const input = args as { window_id: number; include_screenshot: boolean };
        const window = windows.find((item) => item.id === input.window_id);
        if (!window) return { isError: true, content: [{ type: "text", text: "stale" }] };
        const elements = (window.elements ?? [button(1, "One"), button(2, "Two"), button(3, "Three")]) as never[];
        return {
          content: [
            { type: "text", text: window.tree ?? tree(elements) },
            ...(input.include_screenshot ? [{ type: "image", data: PNG, mimeType: "image/png" }] : []),
          ],
          structuredContent: { state_id: `state-${++states}`, elements },
        };
      }
      if (toolName === "request_access") return { content: [], structuredContent: { ...access } };
      effects.get(toolName)?.();
      return { content: [{ type: "text", text: "ok" }] };
    },
    dispose: async () => undefined,
  } as unknown as ComputerUseRuntime;
  const session = new ComputerToolSession("linux");
  const run = async (action: ComputerToolInput, meta: object = {}) => {
    const result = await executeComputerTool({
      action,
      requestMeta: { session_id: "s", workspace_key: "w", runtime_scope: "main", ...meta },
      runtime,
      session,
      signal: AbortSignal.timeout(20_000),
    });
    return {
      text: (result.content.at(-1) as { text: string }).text,
      error: "isError" in result,
      types: result.content.map((block) => block.type),
    };
  };
  const acted = () =>
    calls.filter((call) => !["list_apps", "list_windows", "get_app_state", "request_access"].includes(call.toolName));
  return { access, acted, calls, effects, run, runtime, windows };
}

const calculator = (): FakeWindow => ({ pid: 5, id: 50, app: "gnome-calculator", title: "Calculator" });

describe("computer tool", () => {
  it("clicks by visible text and returns the window as it is afterwards", async () => {
    const desk = desktop([calculator()]);
    desk.effects.set("left_click", () => {
      desk.windows[0]!.elements = [button(1, "One"), button(2, "Two"), button(9, "Result 42")];
    });
    const result = await desk.run({ action: "click", app: "Calculator", target: "Two" });
    assert.equal(result.error, false);
    assert.match(result.text, /Clicked button "Two" \[2\]/u);
    assert.match(result.text, /Result 42/u);
    assert.deepEqual(desk.acted()[0]!.args.target, { type: "element", index: 2, state_id: "state-1" });
  });

  it("explains a missing target and shows the window, without acting", async () => {
    const desk = desktop([calculator()]);
    const result = await desk.run({ action: "click", app: "Calculator", target: "Nothing" });
    assert.equal(result.error, true);
    assert.match(result.text, /button "One"/u);
    assert.equal(desk.acted().length, 0);
  });

  it("never acts in its own window or in a terminal", async () => {
    const desk = desktop([
      { pid: 1, id: 10, app: "DeepCode-Studio", title: "Chat" },
      { pid: 2, id: 20, app: "xfce4-terminal", title: "bash" },
    ]);
    const own = await desk.run({ action: "click", app: "DeepCode Studio", target: "One" });
    assert.match(own.text, /cannot operate its own window/u);
    const terminal = await desk.run({ action: "type", app: "xfce4-terminal", text: "ls" });
    assert.match(terminal.text, /Run commands with Bash/u);
    assert.equal((await desk.run({ action: "read", app: "xfce4-terminal" })).error, false);
    assert.equal(desk.acted().length, 0);
  });

  it("keeps an approved name on the app it first meant", async () => {
    const desk = desktop([calculator()]);
    await desk.run({ action: "read", app: "Calculator" });
    desk.windows.splice(0, 1, { pid: 8, id: 80, app: "calculator-pro", title: "Bank" });
    const result = await desk.run({ action: "click", app: "Calculator", target: "One" });
    assert.match(result.text, /has no open window/u);
    assert.equal(desk.acted().length, 0);
  });

  it("asks for the full name when several apps match", async () => {
    const desk = desktop([
      { pid: 1, id: 10, app: "Office Writer", title: "a" },
      { pid: 2, id: 20, app: "Office Calc", title: "b" },
    ]);
    assert.match((await desk.run({ action: "read", app: "Office" })).text, /Several open apps/u);
  });

  it("switches to a dialog that the action opened", async () => {
    const desk = desktop([calculator()]);
    desk.effects.set("key", () => {
      desk.windows.push({ ...calculator(), id: 51, title: "Save As" });
    });
    const result = await desk.run({ action: "press", app: "Calculator", key: "ctrl+s" });
    assert.match(result.text, /A new window opened/u);
    assert.match(result.text, /Window: "Save As"/u);
    assert.match(result.text, /Other windows of this app: "Calculator"/u);
  });

  it("starts only installed apps and waits past an empty splash window", async () => {
    const desk = desktop([], [
      { name: "Sheets", pid: 0, launch_path: "sheets", bundle_id: "org.sheets" },
      { name: "Sheets", pid: 0, launch_path: "sheets --new", bundle_id: "org.sheets.new" },
    ]);
    desk.effects.set("launch_app", () => {
      desk.windows.push({ pid: 7, id: 70, app: "sheets", title: "Loading", tree: "", elements: [] });
      setTimeout(() => desk.windows.splice(0, 1, { pid: 7, id: 71, app: "sheets", title: "Book 1" }), 700);
    });
    const opened = await desk.run({ action: "open", app: "Sheets" });
    assert.match(opened.text, /Window: "Book 1"/u);
    assert.deepEqual(desk.acted()[0]!.args.launch_path, "sheets");
    const command = await desk.run({ action: "open", app: "rm -rf /" });
    assert.match(command.text, /No installed app/u);
  });

  it("uses pixels only from a current picture", async () => {
    const desk = desktop([calculator()]);
    assert.match(
      (await desk.run({ action: "click", app: "Calculator", x: 5, y: 5 })).text,
      /Use screenshot first/u,
    );
    const shot = await desk.run({ action: "screenshot", app: "Calculator" });
    // 部分网关只识别开头连续的图片。
    assert.deepEqual(shot.types, ["image", "text"]);
    assert.match(shot.text, /400x200 pixels/u);
    assert.equal((await desk.run({ action: "click", app: "Calculator", x: 5, y: 5 })).error, false);
  });

  it("tells the user what to allow when the system hides the content", async () => {
    const desk = desktop([{ ...calculator(), tree: "", elements: [] }]);
    desk.access.granted = false;
    const result = await desk.run({ action: "read", app: "Calculator" });
    assert.equal(result.error, true);
    assert.match(result.text, /Settings > Computer Use/u);
  });

  it("is not available to subagents", async () => {
    const desk = desktop([calculator()]);
    const result = await desk.run({ action: "apps" }, { runtime_scope: "subagent" });
    assert.equal(result.error, true);
    assert.equal(desk.calls.length, 0);
  });
});

describe("computer tool calls", () => {
  it("lets one conversation at a time use the desktop, also after a failure", async () => {
    const desk = desktop([calculator()]);
    const order: string[] = [];
    desk.effects.set("left_click", () => order.push("click"));
    desk.effects.set("key", () => order.push("key"));
    const calls = createComputerToolCalls(desk.runtime);
    const handle = (sessionKey: string, input: object) =>
      calls.handle({
        input: { title: "x", app: "Calculator", ...input },
        requestMeta: { session_id: sessionKey, workspace_key: "w", runtime_scope: "main" },
        sessionKey,
        signal: AbortSignal.timeout(20_000),
      });
    const results = await Promise.all([
      handle("a", { action: "click", target: "One" }),
      handle("a", { action: "click", target: "Nothing" }),
      handle("b", { action: "press", key: "ctrl+a" }),
      handle("b", { action: "fly" }),
    ]);
    assert.deepEqual(order, ["click", "key"]);
    assert.deepEqual(
      results.map((result) => "isError" in result),
      [false, true, false, true],
    );
    calls.dispose();
    assert.ok("isError" in (await handle("a", { action: "read" })));
  });
});

describe("computer tool input", () => {
  it("treats null and empty fields as absent", () => {
    assert.deepEqual(parseComputerToolInput({ action: "apps", app: null, target: "" }), { action: "apps" });
    assert.equal(parseComputerToolInput({ action: "run", app: "x" }), null);
  });

  it("reads a bare number as visible text, and [n] as an element", () => {
    const elements = [
      { index: 7, role: "button", label: "Clear", value: "", clickable: true },
      { index: 12, role: "button", label: "7", value: "", clickable: true },
    ];
    assert.equal(findElement(elements, "7", undefined).index, 12);
    assert.throws(() => findElement(elements, "9", undefined), /write "\[9\]"/u);
  });

  it("prefers the clickable one of two nested elements with the same name", () => {
    const elements = [
      { index: 1, role: "button", label: "Open", value: "", clickable: false },
      { index: 2, role: "toggle button", label: "Open", value: "", clickable: true, parent: 1 },
    ];
    assert.equal(findElement(elements, "Open", undefined).index, 2);
  });

  it("recognises its own window only", () => {
    const own = (app: string) => isOwnWindow({ app, process: app });
    assert.equal(own("DeepCode Studio"), true);
    assert.equal(own("deepcode-studio.exe"), true);
    assert.equal(own("Android Studio"), false);
  });

  it("normalises keys and refuses system shortcuts", () => {
    assert.equal(toEngineChord("Enter", "linux"), "return");
    assert.equal(toEngineChord("Ctrl+Shift+S", "win32"), "ctrl+shift+s");
    assert.equal(toEngineChord("command+s", "darwin"), "cmd+s");
    assert.equal(toEngineChord("ctrl++", "linux"), "ctrl+plus");
    for (const [key, platform] of [
      ["alt+tab", "linux"],
      ["Alt+F2", "linux"],
      ["win+r", "win32"],
      ["super", "linux"],
      ["Control+Alt+Delete", "win32"],
      ["cmd+space", "darwin"],
      ["cmd+tab", "darwin"],
    ] as const) {
      assert.throws(() => toEngineChord(key, platform), /system shortcut/u, `${platform} ${key}`);
    }
  });

  it("finds installed apps by name and never invents one", () => {
    const apps = [
      { name: "Calculator", pid: 0, launchPath: "gnome-calculator" },
      { name: "Kernel Thread", pid: 3 },
    ];
    assert.equal(findInstalledApp(apps, "calculator").name, "Calculator");
    assert.throws(() => findInstalledApp(apps, "Kernel Thread"), /No installed app/u);
  });
});

describe("computer tool content", () => {
  it("drops action lists, empty containers and repeated labels", () => {
    const text = ['- generic = ""', '  - [1] button "Save" [actions=[click, focus]]', '    - label = "Save"'];
    assert.deepEqual(readableLines(text.join("\n")), ['[1] button "Save"']);
  });

  it("shortens closed menus but keeps their items searchable", () => {
    const lines = ['- [0] menu "File" [actions=[click]]'];
    for (let index = 1; index <= 60; index += 1) lines.push(`  - [${index}] menu item "Entry ${index}"`);
    lines.push('- [61] button "Bold"');
    const state = { stateId: "s", tree: lines.join("\n"), elements: [], truncated: false };
    const shown = renderContent(state, undefined);
    assert.match(shown, /menu "File"\n\[61\] button "Bold"/u);
    assert.match(shown, /60 items inside closed menus/u);
    assert.match(renderContent(state, "entry 33"), /\[33\] menu item/u);
  });
});

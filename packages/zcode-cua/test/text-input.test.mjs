import assert from "node:assert/strict";
import test from "node:test";
import { createCuaDriverRuntime } from "../runtime.js";
import { isTerminalAppName } from "../text-input.js";

const ARABIC = "مرحبا بالعالم 123";

/** 用一个带剪贴板的假驱动验证「粘贴后放回原内容」，而不是只数调用次数。 */
function fixture({ platform = "linux", env = {}, appName = "gnome-text-editor", clipboard } = {}) {
  const calls = [];
  const board = { text: clipboard?.text, types: clipboard?.types ?? ["UTF8_STRING"] };
  const pasted = [];
  const ok = (value = {}) => ({
    isError: false,
    text: "ok",
    structuredJson: JSON.stringify(value),
  });
  const runtime = createCuaDriverRuntime(
    {
      async callTool(name, json) {
        const args = JSON.parse(json);
        calls.push({ name, args });
        if (name === "list_windows")
          return ok({ windows: [{ pid: 42, window_id: 10, app_name: appName, title: "t" }] });
        if (name === "clipboard_read")
          return board.text === undefined && !clipboard?.types
            ? { isError: true, text: "empty" }
            : ok({ text: board.text ?? null, types: board.types });
        if (name === "clipboard_write") {
          if (clipboard?.locked) return { isError: true, text: "locked" };
          board.text = args.text;
        }
        if (name === "hotkey" && args.keys[1] === "v") pasted.push(board.text);
        if (name === "get_window_state")
          return ok({
            snapshot_id: "s1",
            window_id: 10,
            elements: [{ element_index: 3, element_token: "s1:3", role: "entry", label: "Name" }],
          });
        return ok();
      },
    },
    { platform, env },
  );
  const execute = (toolName, args = {}) =>
    runtime.execute({ toolName, arguments: { app_ref: { pid: 42 }, window_id: 10, ...args } });
  return { board, calls, execute, pasted, names: () => calls.map((call) => call.name) };
}

test("Linux 的阿拉伯文经剪贴板完整送达，并放回用户原来的内容", async () => {
  const { board, calls, execute, pasted } = fixture({ clipboard: { text: "user text" } });
  const result = await execute("type", { text: ARABIC });
  assert.equal(result.isError, false);
  assert.deepEqual(pasted, [ARABIC]);
  assert.equal(board.text, "user text");
  const paste = calls.find((call) => call.name === "hotkey").args;
  assert.deepEqual([paste.pid, paste.window_id, paste.keys], [42, 10, ["ctrl", "v"]]);
  assert.equal(
    calls.some((call) => call.name === "type_text"),
    false,
  );
});

test("输入到指定元素时先取得焦点", async () => {
  const { execute, names } = fixture();
  await execute("get_app_state");
  await execute("type", { target: 3, text: ARABIC });
  assert.ok(names().indexOf("click") < names().indexOf("hotkey"));
});

test("replace 先全选，且从不按删除键", async () => {
  const { calls, execute, pasted } = fixture();
  await execute("type", { text: "new", replace: true });
  const keys = calls.filter((call) => call.name === "hotkey").map((call) => call.args.keys);
  assert.deepEqual(keys, [
    ["ctrl", "a"],
    ["ctrl", "v"],
  ]);
  assert.deepEqual(pasted, ["new"]);
  assert.equal(
    calls.some((call) => call.name === "press_key"),
    false,
  );
});

test("剪贴板是图片时，ASCII 直接输入，不毁掉它", async () => {
  const { calls, execute } = fixture({ clipboard: { types: ["image/png"] } });
  await execute("type", { text: "plain" });
  assert.equal(
    calls.some((call) => call.name === "clipboard_write"),
    false,
  );
  assert.equal(calls.at(-1).name, "type_text");
});

test("剪贴板不可用时，多字节文字报告失败而不是截断", async () => {
  const { execute, names } = fixture({ clipboard: { locked: true } });
  const result = await execute("type", { text: ARABIC });
  assert.equal(result.isError, true);
  assert.equal(names().includes("type_text"), false);
});

test("终端、Wayland 的 ASCII 和其他平台保持直接输入", async () => {
  for (const options of [
    { appName: "xfce4-terminal" },
    { env: { WAYLAND_DISPLAY: "wayland-0" } },
    { platform: "darwin" },
    { platform: "win32" },
  ]) {
    const { execute, names } = fixture(options);
    await execute("type", { text: "plain" });
    assert.equal(names().at(-1), "type_text", JSON.stringify(options));
    assert.equal(names().includes("clipboard_write"), false, JSON.stringify(options));
  }
});

test("paste 送到指定窗口，macOS 用 cmd", async () => {
  const { calls, execute } = fixture({ platform: "darwin" });
  await execute("paste", { text: "hi" });
  const { args } = calls.find((call) => call.name === "hotkey");
  assert.deepEqual([args.pid, args.window_id, args.keys], [42, 10, ["cmd", "v"]]);
});

test("终端识别不误伤普通应用", () => {
  for (const name of [
    "gnome-terminal-",
    "xterm",
    "Windows Terminal",
    "powershell.exe",
    "iTerm2",
    "kitty",
  ])
    assert.equal(isTerminalAppName(name), true, name);
  for (const name of [
    "Calculator",
    "Football Manager",
    "gnome-text-editor",
    "Commander",
    undefined,
  ])
    assert.equal(isTerminalAppName(name), false, String(name));
});

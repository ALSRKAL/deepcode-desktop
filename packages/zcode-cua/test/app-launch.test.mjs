import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { createAppLauncher, launchEnvironment, splitCommand } from "../app-launch.js";

function fakeSpawn(exitCodes) {
  const started = [];
  const spawn = (command, args, options) => {
    started.push({ command, args, options });
    const child = Object.assign(new EventEmitter(), { unref() {} });
    const code = exitCodes[command];
    if (code === "missing") queueMicrotask(() => child.emit("error", new Error("ENOENT")));
    else if (code !== undefined) queueMicrotask(() => child.emit("exit", code));
    return child;
  };
  return { spawn, started };
}

test("Linux 按桌面登记项启动，并且不关闭标准输入输出", async () => {
  const { spawn, started } = fakeSpawn({ "gtk-launch": 0 });
  const launch = createAppLauncher({ platform: "linux", env: { DISPLAY: ":1" }, spawn });
  const result = await launch({
    bundle_id: "org.gnome.Calculator",
    launch_path: "gnome-calculator",
  });
  assert.equal(result.isError, false);
  assert.equal(started.length, 1);
  assert.deepEqual(started[0].args, ["org.gnome.Calculator"]);
  assert.equal(started[0].options.stdio, "ignore");
  assert.equal(started[0].options.detached, true);
});

test("登记项启动失败时改用登记的命令，且不经过 shell", async () => {
  const { spawn, started } = fakeSpawn({ "gtk-launch": "missing", libreoffice: 0 });
  const launch = createAppLauncher({ platform: "linux", env: {}, spawn });
  await launch({ bundle_id: "libreoffice-calc", launch_path: "libreoffice --calc" });
  assert.deepEqual([started[1].command, started[1].args], ["libreoffice", ["--calc"]]);
  assert.equal(started[1].options.shell, undefined);
});

test("启动不了时报告失败", async () => {
  const { spawn } = fakeSpawn({ "gtk-launch": 2, nope: "missing" });
  const launch = createAppLauncher({ platform: "linux", env: {}, spawn });
  assert.equal((await launch({ bundle_id: "nope", launch_path: "nope" })).isError, true);
});

test("宿主自己的变量不传给被启动的应用", () => {
  const env = {
    ELECTRON_RUN_AS_NODE: "1",
    ZCODE_TOKEN: "x",
    LD_LIBRARY_PATH: "/tmp",
    DISPLAY: ":1",
    HOME: "/h",
  };
  assert.deepEqual(launchEnvironment(env), { DISPLAY: ":1", HOME: "/h" });
});

test("其他平台交给驱动，启动瞬间没有 ELECTRON_RUN_AS_NODE，之后恢复", async () => {
  const before = process.env.ELECTRON_RUN_AS_NODE;
  process.env.ELECTRON_RUN_AS_NODE = "1";
  try {
    let seen = "unset";
    const callDriver = async () => {
      seen = process.env.ELECTRON_RUN_AS_NODE;
      return { isError: false, text: "ok" };
    };
    await createAppLauncher({ platform: "win32", env: {}, callDriver })({ launch_path: "x.exe" });
    assert.equal(seen, undefined);
    assert.equal(process.env.ELECTRON_RUN_AS_NODE, "1");
  } finally {
    if (before === undefined) delete process.env.ELECTRON_RUN_AS_NODE;
    else process.env.ELECTRON_RUN_AS_NODE = before;
  }
});

test("只传驱动声明过的字段，有确切标识就不用名字", async () => {
  const sent = [];
  const launcher = (platform, fields, spawn) =>
    createAppLauncher({
      platform,
      env: {},
      spawn,
      listTools: async () =>
        JSON.stringify([
          {
            name: "launch_app",
            inputSchema: { properties: Object.fromEntries(fields.map((field) => [field, {}])) },
          },
        ]),
      callDriver: async (_tool, args) => {
        sent.push(args);
        return { isError: platform === "win32", text: "" };
      },
    });
  const mac = launcher("darwin", ["bundle_id", "name"]);
  await mac({ name: "TextEdit", bundle_id: "com.apple.TextEdit", launch_path: "/A/TextEdit.app" });
  await mac({ name: "TextEdit", launch_path: "/A/TextEdit.app" });
  assert.deepEqual(sent, [{ bundle_id: "com.apple.TextEdit" }, { name: "TextEdit" }]);

  const { spawn, started } = fakeSpawn({ "C:\\App\\a.exe": 0 });
  const windows = launcher("win32", ["launch_path"], spawn);
  const result = await windows({ name: "A", launch_path: "C:\\App\\a.exe" });
  assert.equal(result.isError, false);
  assert.equal(started.length, 1);
  assert.equal((await windows({ name: "A", launch_path: "a.exe --x" })).isError, true);
  assert.equal(started.length, 1);
});

test("命令按引号切分", () => {
  assert.deepEqual(splitCommand('"/opt/My App/run" --new-window'), [
    "/opt/My App/run",
    "--new-window",
  ]);
});

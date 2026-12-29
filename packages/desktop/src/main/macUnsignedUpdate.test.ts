import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ app: { getPath: () => "/tmp", quit: () => {} }, net: { fetch: vi.fn() } }));

const { appBundlePathFromExecPath, buildMacSwapScript, createSwapHelperStarter, pickMacUpdateFile } = await import("./macUnsignedUpdate.js");

const file = (name: string) => ({ url: new URL(`https://example.test/v0.1.4/${name}`), info: { url: name, sha2: "a".repeat(64) } });

describe("macOS in-place updater (no Developer ID)", () => {
  it("finds the .app bundle from the executable path", () => {
    expect(appBundlePathFromExecPath("/Applications/DeepCode Studio.app/Contents/MacOS/DeepCode Studio")).toBe(
      "/Applications/DeepCode Studio.app",
    );
    expect(appBundlePathFromExecPath("/usr/bin/node")).toBeNull();
  });

  it("installs from the .zip, never the .dmg", () => {
    expect(pickMacUpdateFile([file("x-mac-arm64.dmg"), file("x-mac-arm64.zip")])?.info.url).toBe("x-mac-arm64.zip");
    expect(pickMacUpdateFile([file("x-mac-arm64.dmg")])).toBeNull();
  });

  it("swap script waits for the app, swaps with rollback, reopens, and quotes paths", () => {
    const script = buildMacSwapScript({
      pid: 4242,
      target: "/Applications/DeepCode Studio.app",
      staged: "/tmp/it's/DeepCode Studio.app",
    });
    expect(script).toContain("PID=4242");
    expect(script).toContain(`TARGET='/Applications/DeepCode Studio.app'`);
    expect(script).toContain(`STAGED='/tmp/it'\\''s/DeepCode Studio.app'`);
    expect(script).toMatch(/kill -0 "\$PID"/);
    expect(script).toContain('mv "$TARGET.previous" "$TARGET"');
    expect(script).toContain('open "$TARGET"');
  });
});

// The real script on small folders. `open` and `xattr` are replaced by stand-ins, nothing is launched.
describe.skipIf(process.platform === "win32")("macOS swap script", () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  function setup(options: { files?: number; stagedComplete?: boolean; mv?: string } = {}) {
    const root = mkdtempSync(join(tmpdir(), "mac-swap-"));
    roots.push(root);
    const target = join(root, "Apps", "Deep Code.app");
    const work = join(root, "work");
    const staged = join(work, "app", "Deep Code.app");
    const bin = join(root, "bin");
    const opened = join(root, "opened");
    for (const [path, version] of [[target, "old"], [staged, "new"]] as const) {
      mkdirSync(join(path, "Contents", "MacOS"), { recursive: true });
      writeFileSync(join(path, "Contents", "version"), version);
      if (path === target || options.stagedComplete !== false) writeFileSync(join(path, "Contents", "Info.plist"), "");
    }
    for (let i = 0; i < (options.files ?? 0); i++) writeFileSync(join(target, "Contents", `f${i}`), "");
    mkdirSync(bin);
    const stub = (name: string, body: string) => {
      writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    };
    stub("open", `echo x >> '${opened}'`);
    stub("xattr", "exit 0");
    if (options.mv) stub("mv", options.mv);
    const run = (pid: number, waitSeconds = 20) => {
      const scriptPath = join(work, "swap.sh");
      writeFileSync(scriptPath, buildMacSwapScript({ pid, target, staged, waitSeconds }));
      return new Promise<number | null>((resolve) =>
        spawn("/bin/sh", [scriptPath], { env: { PATH: `${bin}:/usr/bin:/bin` }, stdio: "ignore" }).on("exit", resolve),
      );
    };
    return {
      run,
      state: () => ({
        version: readFileSync(join(target, "Contents", "version"), "utf8"),
        inside: readdirSync(target),
        apps: readdirSync(join(root, "Apps")),
        opened: existsSync(opened) ? readFileSync(opened, "utf8").trim().split("\n").length : 0,
        locked: existsSync(join(work, "swap.lock")),
      }),
    };
  }
  /** Stands for the running app; closes by itself after the given time. */
  const appRunningFor = (seconds: number) => spawn("sleep", [String(seconds)], { stdio: "ignore" });
  const clean = { inside: ["Contents"], apps: ["Deep Code.app"], locked: false };

  it("puts the new version in place after the app closed", async () => {
    const { run, state } = setup();
    expect(await run(appRunningFor(0.3).pid!)).toBe(0);
    expect(state()).toEqual({ ...clean, version: "new", opened: 1 });
  });

  it("two scripts waiting for the same app never put one app inside the other", async () => {
    for (let round = 0; round < 6; round++) {
      const { run, state } = setup({ files: 800 });
      const pid = appRunningFor(0.3).pid!;
      await Promise.all([run(pid), run(pid)]);
      expect(state()).toEqual({ ...clean, version: "new", opened: 1 });
    }
  }, 30_000);

  it("changes nothing while the app is still running", async () => {
    const { run, state } = setup();
    const running = appRunningFor(30);
    expect(await run(running.pid!, 1)).toBe(1);
    running.kill();
    expect(state()).toEqual({ ...clean, version: "old", opened: 0 });
  });

  it("keeps and reopens the old version when the new one is incomplete", async () => {
    const { run, state } = setup({ stagedComplete: false });
    await run(appRunningFor(0).pid!);
    expect(state()).toEqual({ ...clean, version: "old", opened: 1 });
  });

  it("puts the old version back when moving the new one fails halfway", async () => {
    const { run, state } = setup({
      mv: `case "$1" in */work/*) mkdir -p "$2/Contents"; exit 1;; esac; exec /bin/mv "$@"`,
    });
    await run(appRunningFor(0).pid!);
    expect(state()).toEqual({ ...clean, version: "old", opened: 1 });
  });
});

describe("starting the swap helper", () => {
  it("starts one helper for repeated clicks and allows another after it gave up", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mac-swap-start-"));
    const helpers: EventEmitter[] = [];
    const start = createSwapHelperStarter(() => {
      const helper = Object.assign(new EventEmitter(), { unref: () => {} });
      helpers.push(helper);
      return helper as never;
    });
    const path = join(dir, "swap.sh");
    expect(await Promise.all([start(path, "1"), start(path, "2")])).toEqual([true, false]);
    expect(await start(path, "3")).toBe(false);
    expect(readFileSync(path, "utf8")).toBe("1");
    helpers[0]!.emit("exit", 1);
    expect(await start(path, "4")).toBe(true);
    expect(helpers).toHaveLength(2);
    rmSync(dir, { recursive: true, force: true });
  });
});

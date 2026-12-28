// 轻量更新：签名、版本、篡改、启动失败回退、降级保护、站点停用。全部用临时目录和测试密钥。
import { generateKeyPairSync, sign } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { brotliCompressSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { chooseLiveVersion, refuseAfterCrash } from "./boot.js";
import {
  applyStopped,
  installLightUpdate,
  markProven,
  pruneVersions,
  wantsOffer,
} from "./install.js";
import { isAllowedPath, parseManifest, sha256 } from "./package.js";
import { relaunchApp } from "./relaunch.js";
import { readState, versionDir } from "./store.js";

const keys = generateKeyPairSync("ed25519");
const publicKey = keys.publicKey.export({ type: "spki", format: "der" }).toString("base64");
const VERSION = "3.16.2-20261228.1";
let base: string;
let liveDir: string;
let resourcesPath: string;

const FILES = {
  "out/main/gui.js": "main v2",
  "out/renderer/index.html": "<p>v2</p>",
  "glm/zcode.cjs": "agent v2",
};

/** 与打包脚本相同的格式；`change` 用来制造坏包。 */
function pack(id: string, sequence: number, change: { files?: Record<string, string>; manifest?: object; key?: typeof keys.privateKey; archive?: Buffer } = {}) {
  const files = Object.entries(change.files ?? FILES);
  const archive = brotliCompressSync(Buffer.from(files.map(([, text]) => text).join("")));
  const manifest = Buffer.from(
    JSON.stringify({
      format: 1,
      id,
      sequence,
      baseVersion: VERSION,
      notes: { ar: "أفضل", en: "Better" },
      archive: { sha256: sha256(archive), size: archive.byteLength },
      files: files.map(([path, text]) => ({ path, sha256: sha256(Buffer.from(text)), size: Buffer.byteLength(text) })),
      ...change.manifest,
    }),
  );
  const bodies: Record<string, Buffer> = {
    "/m": manifest,
    "/s": Buffer.from(sign(null, manifest, change.key ?? keys.privateKey).toString("base64")),
    "/a": change.archive ?? archive,
  };
  return {
    offer: { id, sequence, manifestUrl: "https://dl.test/m", signatureUrl: "https://dl.test/s", archiveUrl: "https://dl.test/a" },
    fetchImpl: (async (url: string) => new Response(new Uint8Array(bodies[new URL(url).pathname]!))) as unknown as typeof fetch,
  };
}

const install = (id: string, sequence: number, change?: Parameters<typeof pack>[2], more = {}) => {
  const { offer, fetchImpl } = pack(id, sequence, change);
  return installLightUpdate(offer, { liveDir, baseVersion: VERSION, publicKey, fetchImpl, allowLoopback: false, ...more });
};
const boot = (more = {}) =>
  chooseLiveVersion({ liveDir, baseVersion: VERSION, publicKey, resourcesPath, ...more })?.id ?? null;
const prove = (id: string, sequence: number) => markProven(liveDir, { id, sequence }, VERSION);

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "live-"));
  liveDir = join(base, "live");
  resourcesPath = join(base, "resources");
  const library = join(resourcesPath, "glm", "node_modules", "ws", "index.js");
  mkdirSync(dirname(library), { recursive: true });
  writeFileSync(library, "library");
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe("installing", () => {
  it("installs a signed update, starts it next time and uses the installed libraries", async () => {
    expect(boot()).toBeNull();
    await install("2-b", 2);
    expect(boot()).toBe("2-b");
    const root = versionDir(liveDir, "2-b");
    expect(readFileSync(join(root, "glm/zcode.cjs"), "utf8")).toBe("agent v2");
    expect(readFileSync(join(root, "glm/node_modules/ws/index.js"), "utf8")).toBe("library");
    // 目录换过位置（AppImage 每次如此）：链接要跟着换。
    const moved = join(base, "other");
    mkdirSync(join(moved, "glm/node_modules"), { recursive: true });
    expect(boot({ resourcesPath: moved })).toBe("2-b");
    expect(existsSync(join(root, "glm/node_modules/ws"))).toBe(false);
    expect(lstatSync(join(root, "glm/node_modules")).isSymbolicLink()).toBe(true);
  });

  it.each([
    ["another key", { key: generateKeyPairSync("ed25519").privateKey }, "bad_signature"],
    ["another full version", { manifest: { baseVersion: "9.9.9" } }, "other_version"],
    ["another id", { manifest: { id: "3-c" } }, "not_the_offer"],
    ["a changed archive", { archive: brotliCompressSync(Buffer.from("main vX<p>v2</p>agent v2")) }, "wrong_archive"],
    ["a path outside its folder", { files: { "out/../../evil.js": "x" } }, "bad_manifest"],
    ["a replaced library", { files: { "glm/node_modules/ws/index.js": "x" } }, "bad_manifest"],
    ["a native file", { files: { "glm/a.node": "x" } }, "bad_manifest"],
  ] as const)("refuses %s and leaves nothing behind", async (_name, change, code) => {
    await expect(install("2-b", 2, change as never)).rejects.toThrow(code);
    expect(readState(liveDir).active).toBeNull();
    expect(existsSync(versionDir(liveDir, "2-b"))).toBe(false);
  });

  it("downloads over https only", async () => {
    const { offer, fetchImpl } = pack("2-b", 2);
    const plain = { ...offer, archiveUrl: "http://dl.test/a" };
    const options = { liveDir, baseVersion: VERSION, publicKey, fetchImpl, allowLoopback: true };
    await expect(installLightUpdate(plain, options)).rejects.toThrow("insecure_url");
  });

  it("does nothing in an app built without a key", async () => {
    await install("2-b", 2);
    expect(boot({ publicKey: "" })).toBeNull();
  });
});

describe("starting", () => {
  it("gives up after two starts that never became ready, and goes back to the last good update", async () => {
    await install("1-a", 1);
    expect(boot()).toBe("1-a");
    prove("1-a", 1);
    await install("2-b", 2);
    expect([boot(), boot(), boot(), boot()]).toEqual(["2-b", "2-b", "1-a", "1-a"]);
    expect(readState(liveDir).refused).toEqual([{ id: "2-b", baseVersion: VERSION, reason: "did_not_start" }]);
  });

  it("goes back to the installed version when there is no earlier update", async () => {
    await install("2-b", 2);
    boot();
    refuseAfterCrash(liveDir, "2-b");
    expect(boot()).toBeNull();
    expect(wantsOffer(readState(liveDir), pack("2-b", 2).offer, VERSION)).toBe(false);
  });

  it("a proven update starts for as long as it is not changed", async () => {
    await install("2-b", 2);
    boot();
    prove("2-b", 2);
    for (let i = 0; i < 5; i += 1) expect(boot()).toBe("2-b");
    writeFileSync(join(versionDir(liveDir, "2-b"), "out/main/gui.js"), "main vX");
    expect(boot()).toBeNull();
    expect(readState(liveDir).refused[0]?.reason).toBe("files_changed");
  });

  it("a second click on the icon while the app is still opening does not refuse the update", async () => {
    await install("2-b", 2);
    boot();
    boot();
    expect(boot()).toBeNull();
    prove("2-b", 2);
    expect(boot()).toBe("2-b");
  });

  it("a new full version wins, and the old folder is removed", async () => {
    await install("2-b", 2);
    expect(boot({ baseVersion: "3.17.0" })).toBeNull();
    expect(wantsOffer(readState(liveDir), pack("1-n", 1).offer, "3.17.0")).toBe(true);
    await install("3-c", 3);
    await pruneVersions(liveDir, null);
    expect(existsSync(versionDir(liveDir, "2-b"))).toBe(false);
    expect(existsSync(join(resourcesPath, "glm/node_modules/ws/index.js"))).toBe(true);
  });

  it("survives a broken state file", async () => {
    await install("2-b", 2);
    writeFileSync(join(liveDir, "state.json"), "{");
    expect(boot()).toBeNull();
    const { bucket } = readState(liveDir);
    expect(bucket).toBeGreaterThanOrEqual(0);
    expect(bucket).toBeLessThan(100);
  });
});

describe("the owner's side", () => {
  it("a stopped update is not started again and is not downloaded again", async () => {
    await install("1-a", 1);
    boot();
    prove("1-a", 1);
    await install("2-b", 2);
    boot();
    prove("2-b", 2);
    expect(applyStopped(liveDir, ["2-b"])).toBe(true);
    expect(applyStopped(liveDir, ["2-b"])).toBe(false);
    expect(boot()).toBe("1-a");
    expect(wantsOffer(readState(liveDir), pack("2-b", 2).offer, VERSION)).toBe(false);
    expect(applyStopped(liveDir, ["1-a", "2-b"])).toBe(true);
    expect(boot()).toBeNull();
  });

  it("never goes to an older update that is offered again", async () => {
    await install("2-b", 2);
    expect(wantsOffer(readState(liveDir), pack("1-a", 1).offer, VERSION)).toBe(false);
    expect(wantsOffer(readState(liveDir), pack("2-b", 2).offer, VERSION)).toBe(false);
    expect(wantsOffer(readState(liveDir), pack("3-c", 3).offer, VERSION)).toBe(true);
  });
});

describe("small rules", () => {
  it("code in an update finds packages in the installed app, by import, require and require.resolve", () => {
    const app = join(base, "app");
    const root = join(base, "update");
    const module = join(app, "node_modules", "only-installed");
    for (const dir of [module, join(app, "out/live"), join(root, "out/main")])
      mkdirSync(dir, { recursive: true });
    writeFileSync(join(module, "index.js"), 'module.exports = "found";');
    writeFileSync(join(app, "out/live/process.mjs"), "");
    writeFileSync(
      join(root, "out/main/a.mjs"),
      `import { createRequire } from "node:module"; import one from "only-installed";
       const require = createRequire(import.meta.url);
       let outside = "hidden"; try { createRequire("${base}/other.js").resolve("only-installed"); outside = "leaked"; } catch {}
       console.log([one, require("only-installed"), require.resolve("only-installed").endsWith("index.js"), typeof require("node:fs").readFileSync, outside].join());`,
    );
    // 真正的 Node 进程：vitest 自己的模块加载器会挡在 hook 前面。
    const hook = pathToFileURL(join(import.meta.dirname, "moduleHook.ts")).href;
    const format = pathToFileURL(join(import.meta.dirname, "package.ts")).href;
    const program = `import { registerHooks } from "node:module";
      registerHooks({ resolve: (s, c, n) => n(s === "./package.js" ? ${JSON.stringify(format)} : s, c) });
      const { resolvePackagesFrom } = await import(${JSON.stringify(hook)});
      resolvePackagesFrom(${JSON.stringify(pathToFileURL(join(app, "out/live/process.mjs")).href)}, ${JSON.stringify(root)});
      await import(${JSON.stringify(pathToFileURL(join(root, "out/main/a.mjs")).href)});`;
    const out = execFileSync(process.execPath, ["--input-type=module", "-e", program], { encoding: "utf8" });
    expect(out.trim()).toBe("found,found,true,function,hidden");
  });

  it("knows which paths an update may write", () => {
    for (const path of ["out/main/a.js", "glm/packages/x/.zcode-plugin/plugin.json"]) expect(isAllowedPath(path)).toBe(true);
    for (const path of ["out", "/out/a", "other/a", "out//a", "out/./a", "out/a\\b", "out/C:x", "glm/x.DLL", "manifest.json"])
      expect(isAllowedPath(path)).toBe(false);
  });

  it("refuses two paths that are one file on Windows", () => {
    const file = { sha256: "a".repeat(64), size: 1 };
    const manifest = { format: 1, id: "1-a", sequence: 1, baseVersion: VERSION, archive: file, files: [{ ...file, path: "out/A.js" }, { ...file, path: "out/a.js" }] };
    expect(parseManifest(Buffer.from(JSON.stringify(manifest)))).toBeNull();
  });

  it("reopens the AppImage file, not the folder that disappears", () => {
    const calls: unknown[] = [];
    relaunchApp({ relaunch: (options) => void calls.push(options) }, { APPIMAGE: "/apps/DeepCode.AppImage" });
    if (process.platform === "linux") expect(calls[0]).toMatchObject({ execPath: "/apps/DeepCode.AppImage" });
  });
});

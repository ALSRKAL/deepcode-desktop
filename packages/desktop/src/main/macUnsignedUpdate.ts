/**
 * macOS 无 Developer ID 签名时的自更新（DeepCode Studio，owner 要求所有平台空中更新）。
 *
 * 修复原因：electron-updater 的 MacUpdater 把下载好的 zip 交给 Squirrel.Mac 安装，
 * Squirrel 要求新包的签名满足当前 App 的 designated requirement。我们的 macOS 包没有
 * Apple 证书（CI 关闭签名，安装脚本只做本地 ad-hoc 签名），Squirrel 必然拒绝，
 * 用户永远停在旧版本。这里在“未签名”时只替换下载与安装两步：
 *  - 检查更新仍走 ManifestUpdateProvider（与其他平台同一份 manifest）；
 *  - 下载 zip、按 manifest 的 sha2（十六进制 SHA-256）校验、ditto 解压、本地 ad-hoc 签名；
 *  - 安装：退出后由一个分离的 shell 脚本等待本进程结束，原子替换 .app 并重新打开。
 * 事件（download-progress / update-downloaded / error）照旧从同一个 updater 发出，
 * 所以 UI 的“下载中 → 重启以更新”流程不变。已用 Developer ID 签名的构建不走这里。
 */
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { access, chmod, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { app, net } from "electron";

const execFileAsync = promisify(execFile);

interface ManifestFile {
  url: URL;
  info: { url: string; sha2?: string; sha512?: string; size?: number };
}
interface UpdaterLike {
  emit(event: string, ...args: unknown[]): boolean;
  autoInstallOnAppQuit: boolean;
  downloadUpdate: (token?: { cancelled?: boolean }) => Promise<string[]>;
  quitAndInstall: (...args: unknown[]) => void;
}
interface Logger {
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
}

/** /Applications/DeepCode Studio.app/Contents/MacOS/DeepCode Studio → /Applications/DeepCode Studio.app */
export function appBundlePathFromExecPath(execPath: string): string | null {
  const marker = ".app/Contents/MacOS/";
  const index = execPath.indexOf(marker);
  return index < 0 ? null : execPath.slice(0, index + ".app".length);
}

/** zip is the only macOS format an in-place update can unpack; dmg needs mounting. */
export function pickMacUpdateFile(files: readonly ManifestFile[]): ManifestFile | null {
  return files.find((file) => file.url.pathname.toLowerCase().endsWith(".zip")) ?? null;
}

/** Waits for the app to exit, swaps the bundle (restoring the old one on failure), reopens it. */
export function buildMacSwapScript(input: { pid: number; target: string; staged: string; waitSeconds?: number }): string {
  const q = (value: string) => `'${value.replace(/'/g, `'\\''`)}'`;
  // 修复原因（2026-12-29，真实用户机器）：两个脚本同时等同一个进程退出，一个在删除
  // "$TARGET.previous"，另一个把旧 App mv 进去，结果新版本被嵌套进旧 .app 目录，macOS 显示应用损坏。
  // 因此：用 mkdir 作原子锁只放行一个脚本；进程仍在运行或新包不完整时什么都不动；
  // 每次 mv 前目标必须不存在，否则 mv 会变成“移动到目录里面”。
  return `#!/bin/sh
PID=${input.pid}
TARGET=${q(input.target)}
STAGED=${q(input.staged)}
LOCK="$(dirname "$0")/swap.lock"
mkdir "$LOCK" 2>/dev/null || exit 0
trap 'rmdir "$LOCK" 2>/dev/null' EXIT
i=0
while kill -0 "$PID" 2>/dev/null; do
  [ $i -lt ${(input.waitSeconds ?? 120) * 2} ] || exit 1
  sleep 0.5; i=$((i+1))
done
if [ -f "$STAGED/Contents/Info.plist" ] && [ -d "$STAGED/Contents/MacOS" ]; then
  rm -rf "$TARGET.previous"
  if [ ! -e "$TARGET.previous" ] && mv "$TARGET" "$TARGET.previous"; then
    if mv "$STAGED" "$TARGET"; then
      rm -rf "$TARGET.previous"
    else
      rm -rf "$TARGET"
      mv "$TARGET.previous" "$TARGET"
    fi
  fi
fi
xattr -dr com.apple.quarantine "$TARGET" 2>/dev/null
open "$TARGET"
`;
}

/** Starts the swap helper; while one is still waiting, further calls start nothing and return false. */
export function createSwapHelperStarter(
  spawnHelper: (scriptPath: string) => Pick<ChildProcess, "once" | "unref"> = (scriptPath) =>
    spawn("/bin/sh", [scriptPath], { detached: true, stdio: "ignore" }),
): (scriptPath: string, script: string) => Promise<boolean> {
  let running = false;
  return async (scriptPath, script) => {
    // 必须在第一个 await 之前占位，否则两次快速点击都会通过检查。
    if (running) return false;
    running = true;
    const release = () => {
      running = false;
    };
    try {
      await writeFile(scriptPath, script);
      await chmod(scriptPath, 0o755);
      const child = spawnHelper(scriptPath);
      // 脚本先于 App 结束 = 它放弃了（App 没有退出）；允许用户再次点击。
      child.once("exit", release);
      child.once("error", release);
      child.unref();
      return true;
    } catch (error) {
      release();
      throw error;
    }
  };
}

export async function isMacBuildWithoutDeveloperId(bundlePath: string): Promise<boolean> {
  try {
    const { stderr } = await execFileAsync("/usr/bin/codesign", ["-dv", "--verbose=2", bundlePath]);
    return /Signature=adhoc|TeamIdentifier=not set/.test(stderr);
  } catch {
    // codesign 失败 = 完全未签名。
    return true;
  }
}

/**
 * 修复原因：Electron 的 fs 把 app.asar 当作目录，rm({ recursive: true }) 删除含有 .app 的文件夹时报
 * ENOTEMPTY。用户下载了更新但没有安装就退出后，再次下载同一版本会一直失败。这里交给系统的 rm。
 */
async function removeFolder(path: string): Promise<void> {
  await execFileAsync("/bin/rm", ["-rf", path]);
}

async function sha256Hex(filePath: string): Promise<string> {
  const { createReadStream } = await import("node:fs");
  const hash = createHash("sha256");
  await new Promise<void>((resolve, reject) => {
    createReadStream(filePath).on("data", (chunk) => hash.update(chunk)).on("end", resolve).on("error", reject);
  });
  return hash.digest("hex");
}

export function installMacUnsignedUpdater(updater: UpdaterLike, logger: Logger): void {
  const bundlePath = appBundlePathFromExecPath(process.execPath);
  if (!bundlePath) return;
  let staged: { appPath: string; version: string } | null = null;
  const startSwapHelper = createSwapHelperStarter();
  // Squirrel 不参与：退出时不自动安装，只在用户点击“重启以更新”时替换。
  updater.autoInstallOnAppQuit = false;

  updater.downloadUpdate = async (token) => {
    const state = (updater as unknown as {
      updateInfoAndProvider?: { info: { version: string }; provider: { resolveFiles(info: unknown): ManifestFile[] } };
    }).updateInfoAndProvider;
    if (!state) throw new Error("Please check update first");
    const file = pickMacUpdateFile(state.provider.resolveFiles(state.info));
    if (!file) throw new Error("The update has no macOS .zip file");
    const expected = file.info.sha2?.toLowerCase();
    if (!expected || !/^[0-9a-f]{64}$/.test(expected)) throw new Error("The update has no SHA-256 checksum");
    await access(dirname(bundlePath), constants.W_OK).catch(() => {
      throw new Error(`No permission to replace ${bundlePath}. Reinstall with the install command.`);
    });

    const workDir = join(app.getPath("temp"), "deepcode-mac-update", state.info.version);
    await removeFolder(workDir);
    await mkdir(workDir, { recursive: true });
    const zipPath = join(workDir, "update.zip");

    const response = await net.fetch(file.url.href);
    if (!response.ok || !response.body) throw new Error(`Update download failed: HTTP ${response.status}`);
    const total = Number(response.headers.get("content-length")) || file.info.size || 0;
    const out = createWriteStream(zipPath);
    const started = Date.now();
    let transferred = 0;
    let lastEmit = 0;
    const reader = response.body.getReader();
    try {
      for (;;) {
        if (token?.cancelled) throw new Error("cancelled");
        const { done, value } = await reader.read();
        if (done) break;
        transferred += value.byteLength;
        if (!out.write(value)) await new Promise((r) => out.once("drain", r));
        const now = Date.now();
        if (now - lastEmit > 500) {
          lastEmit = now;
          const seconds = Math.max(0.001, (now - started) / 1000);
          updater.emit("download-progress", {
            percent: total ? (transferred / total) * 100 : 0,
            bytesPerSecond: transferred / seconds,
            transferred,
            total,
            delta: value.byteLength,
          });
        }
      }
    } finally {
      await new Promise<void>((r) => out.end(r));
    }

    const actual = await sha256Hex(zipPath);
    if (actual !== expected) {
      await removeFolder(workDir);
      throw new Error("sha2 checksum mismatch: the downloaded update is corrupted or was altered");
    }
    const unpackDir = join(workDir, "app");
    await execFileAsync("/usr/bin/ditto", ["-x", "-k", zipPath, unpackDir]);
    const appName = (await readdir(unpackDir)).find((name) => name.endsWith(".app"));
    if (!appName) throw new Error("The update archive has no app inside");
    const appPath = join(unpackDir, appName);
    await execFileAsync("/usr/bin/codesign", ["--force", "--deep", "--sign", "-", appPath]).catch((error: unknown) => {
      logger.warn("[auto-update] mac ad-hoc sign of the update failed", error);
    });
    await rm(zipPath, { force: true });
    staged = { appPath, version: state.info.version };
    logger.info("[auto-update] mac update staged without Squirrel");
    updater.emit("update-downloaded", { ...state.info, downloadedFile: appPath });
    return [appPath];
  };

  updater.quitAndInstall = () => {
    if (!staged) {
      logger.warn("[auto-update] mac quitAndInstall without a staged update");
      return;
    }
    const scriptPath = join(dirname(staged.appPath), "..", "swap.sh");
    void startSwapHelper(
      scriptPath,
      buildMacSwapScript({ pid: process.pid, target: bundlePath, staged: staged.appPath }),
    )
      .then((started) => {
        logger.info(
          started
            ? "[auto-update] mac update swap scheduled; quitting"
            : "[auto-update] mac update swap already waiting; quitting again",
        );
        app.quit();
      })
      .catch((error: unknown) => {
        logger.error("[auto-update] mac update install failed", error);
        updater.emit("error", error instanceof Error ? error : new Error(String(error)));
      });
  };
}

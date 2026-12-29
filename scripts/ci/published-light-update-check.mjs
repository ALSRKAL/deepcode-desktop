#!/usr/bin/env node
/**
 * 把一个已签名、尚未发给用户的轻量更新装到“已发布的正式版”上检查，再在 macOS 上走一遍真实的整包更新。
 *
 *   node scripts/ci/published-light-update-check.mjs --app <可执行文件> --packages <目录> --id <id>
 *
 *  1. 正式版下载更新，重启后运行它，并且更新证明了自己。
 *  2. 仅 macOS：打开（被锁定的）更新窗口，点两次“重启以更新”。应用必须在第一次点击后退出，
 *     新版本恰好替换一次，不能嵌套进旧目录（docs/specs/macos-updates.md）。
 *  3. 仅 macOS：同样的点击在没有轻量更新的正式版上，只记录结果，用来证明第 2 步确实测到了那个问题。
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { readLiveState, startControlSite } from "../lib/light-update-check.mjs";
import { walkWelcomeFlow } from "../lib/welcome-flow.mjs";
import { closeDesktopApp, launchDesktopApp, waitForDatabaseReady } from "../lib/zcode-cli-rust-desktop-app.mjs";
import { startFailClosedProxy } from "../lib/zcode-cli-rust-desktop-network.mjs";

const { values } = parseArgs({
  options: { app: { type: "string" }, packages: { type: "string" }, id: { type: "string" } },
});
const executable = resolve(values.app);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(check, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await Promise.resolve().then(check).catch(() => false)) return true;
    await sleep(500);
  }
  return false;
}

const root = mkdtempSync(join(tmpdir(), "light-check-"));
const home = join(root, "home");
const keep = ["PATH", "SystemRoot", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "TMPDIR", "DISPLAY", "XAUTHORITY", "LANG", "ComSpec", "PATHEXT"];
const site = await startControlSite(resolve(values.packages));
const proxy = await startFailClosedProxy({ label: "light-check" });
const env = {
  ...Object.fromEntries(keep.filter((key) => process.env[key]).map((key) => [key, process.env[key]])),
  HOME: home,
  USERPROFILE: home,
  APPDATA: join(home, "AppData", "Roaming"),
  LOCALAPPDATA: join(home, "AppData", "Local"),
  XDG_CONFIG_HOME: join(root, "config"),
  ZCODE_DATA_BASE_DIR: join(root, "data"),
  ZCODE_DESKTOP_HOME_DIR: home,
  ZCODE_DESKTOP_USER_DATA_DIR: join(root, "user-data"),
  ZCODE_DESKTOP_SESSION_DATA_DIR: join(root, "session"),
  DEEPCODE_WEB_ORIGIN: site.origin,
};
for (const dir of [home, env.APPDATA, env.LOCALAPPDATA, env.XDG_CONFIG_HOME, env.ZCODE_DATA_BASE_DIR]) mkdirSync(dir, { recursive: true });

let failed = false;
const report = (ok, name, detail) => {
  if (!ok) failed = true;
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ${JSON.stringify(detail)}`);
};
const open = (electronBinary, extraArgs = []) =>
  launchDesktopApp({ electronBinary, env, proxyUrl: proxy.url, packaged: true, extraArgs: ["--lang=ar", ...extraArgs], timeoutMs: 120_000 });
const running = (handle) => handle.app.evaluate(() => globalThis.__DEEPCODE_LIVE__?.id ?? null);

async function lightUpdateRuns() {
  site.answer = { live: site.offer(values.id) };
  let handle = await open(executable);
  await walkWelcomeFlow(handle.page, { shot: async () => {} });
  await waitForDatabaseReady(handle.page, { timeoutMs: 180_000 });
  const before = await running(handle);
  const installed = await until(() => readLiveState(home)?.active?.id === values.id, 120_000);
  report(before === null && installed, "the release downloads and accepts it", { version: await handle.app.evaluate(({ app }) => app.getVersion()), before, state: readLiveState(home) });
  await closeDesktopApp(handle.app);

  handle = await open(executable);
  await waitForDatabaseReady(handle.page, { timeoutMs: 180_000 });
  const proven = await until(() => readLiveState(home)?.active?.proven === true, 45_000);
  const id = await running(handle);
  report(id === values.id && proven, "it runs after a restart", { running: id, proven });
  await closeDesktopApp(handle.app);
}

const bundleOf = (exe) => exe.slice(0, exe.indexOf(".app/Contents/MacOS/") + 4);
const versionOf = (bundle) =>
  execFileSync("/usr/libexec/PlistBuddy", ["-c", "Print :CFBundleShortVersionString", join(bundle, "Contents/Info.plist")], { encoding: "utf8" }).trim();

/** 一个“更新的正式版”：就是已安装的应用，只改了版本号。 */
async function serveNewerRelease(bundle) {
  const version = "3.16.2-20991231.999";
  const next = join(root, "next", bundle.split("/").at(-1));
  mkdirSync(join(root, "next"));
  execFileSync("ditto", [bundle, next]);
  execFileSync("/usr/libexec/PlistBuddy", ["-c", `Set :CFBundleShortVersionString ${version}`, join(next, "Contents/Info.plist")]);
  const zip = join(root, "next.zip");
  execFileSync("ditto", ["-c", "-k", "--zlibCompressionLevel", "1", "--keepParent", next, zip]);
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(zip)) hash.update(chunk);
  const server = createServer((_request, response) => {
    response.setHeader("content-length", statSync(zip).size);
    createReadStream(zip).pipe(response);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { version, sha2: hash.digest("hex"), url: `http://127.0.0.1:${server.address().port}/next.zip` };
}

/** 下载更新、打开更新窗口、点击“重启以更新”；返回应用在时限内是否退出。 */
async function clickRestartToUpdate(exe, release, { clicks, args = [] }) {
  const handle = await open(exe, args);
  await waitForDatabaseReady(handle.page, { timeoutMs: 180_000 });
  const live = await running(handle);
  await sleep(20_000); // 启动时的更新检查先结束
  const downloaded = await handle.app.evaluate(async (_electron, { version, url, sha2 }) => {
    const { autoUpdater } = process.mainModule.require(`${process.resourcesPath}/app.asar/node_modules/electron-updater`);
    autoUpdater.updateInfoAndProvider = {
      info: { version },
      provider: { resolveFiles: () => [{ url: new URL(url), info: { url, sha2 } }] },
    };
    return autoUpdater.downloadUpdate().then(() => "downloaded", (error) => `ERROR ${error?.message ?? error}`);
  }, release);
  const child = handle.app.process();
  let closedAt = null;
  child.once("exit", () => (closedAt = Date.now()));
  const [updateWindow] = await Promise.all([
    handle.app.waitForEvent("window", { timeout: 30_000 }),
    handle.page.evaluate(() => window.zcode.openUpdateStatusWindow()),
  ]);
  await updateWindow.waitForLoadState("domcontentloaded");
  await sleep(3_000);
  const windows = await handle.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isClosable()));
  const start = Date.now();
  for (let i = 0; i < clicks; i++) {
    updateWindow.evaluate(() => void window.zcode.quitAndInstallUpdate().catch(() => {})).catch(() => {});
    await sleep(300);
  }
  await until(() => closedAt !== null, 25_000);
  return { handle, child, detail: { live, downloaded, windowsClosable: windows, closedAfterMs: closedAt && closedAt - start } };
}

async function fullUpdateOnMac() {
  const bundle = bundleOf(executable);
  const release = await serveNewerRelease(bundle);

  // 对照：正式版自己（不带轻量更新），用一份拷贝，避免影响下面的检查。
  const copy = join(root, "copy", bundle.split("/").at(-1));
  cpSync(bundle, copy, { recursive: true, verbatimSymlinks: true });
  const control = await clickRestartToUpdate(executable.replace(bundle, copy), release, { clicks: 1, args: ["--no-live-update"] });
  console.log(`INFO the release without the light update, one click ${JSON.stringify(control.detail)}`);
  // 先停掉还在等待的替换脚本，再结束应用。
  try {
    execFileSync("pkill", ["-f", "deepcode-mac-update/.*/swap.sh"]);
  } catch {}
  if (control.detail.closedAfterMs === null) control.child.kill("SIGKILL");
  await sleep(4_000);

  const fixed = await clickRestartToUpdate(executable, release, { clicks: 2 });
  report(fixed.detail.live === values.id && fixed.detail.closedAfterMs !== null, "the app closes on the first click", fixed.detail);
  if (fixed.detail.closedAfterMs === null) return;
  const replaced = await until(() => versionOf(bundle) === release.version, 60_000);
  // 替换后还要删除旧版本、清除隔离标记，然后才重新打开；慢机器上不止几秒。
  const swappedAt = Date.now();
  const lines = () => execFileSync("ps", ["-axo", "pid,etime,command"], { encoding: "utf8" }).split("\n");
  // 主进程启动后会改自己的标题，所以看它的窗口进程；旧 App 已退出，之后出现的都属于新版本。
  const windows = () => lines().filter((line) => line.includes(`${bundle}/Contents/Frameworks/`) && line.includes("--type=renderer"));
  const cleaned = await until(() => !existsSync(`${bundle}.previous`), 60_000);
  const cleanedAfterMs = Date.now() - swappedAt;
  const reopened = (await until(() => windows().length > 0, 90_000)) && (await sleep(10_000), windows().length > 0);
  console.log(`INFO after the swap ${JSON.stringify({ cleaned, cleanedAfterMs, checkedAfterMs: Date.now() - swappedAt, processes: lines().filter((line) => /DeepCode|swap\.sh/.test(line)).map((line) => line.slice(0, 200)).slice(0, 8) })}`);
  if (!reopened) {
    try {
      execFileSync("open", [bundle], { encoding: "utf8", stdio: "pipe" });
      await sleep(15_000);
      console.log(`INFO opened by hand: ${JSON.stringify(windows())}`);
    } catch (error) {
      console.log(`INFO opening it by hand: ${error.stderr}`);
    }
  }
  const apps = readdirSync(resolve(bundle, "..")).filter((name) => name.includes("DeepCode"));
  report(replaced && readdirSync(bundle).join() === "Contents" && apps.length === 1 && reopened, "the new version is in place once and opened", { version: existsSync(join(bundle, "Contents/Info.plist")) ? versionOf(bundle) : null, inside: readdirSync(bundle), apps, reopened });
}

try {
  await lightUpdateRuns();
  if (!failed && process.platform === "darwin") await fullUpdateOnMac();
} catch (error) {
  report(false, "the check itself", String(error?.stack ?? error));
}
process.exit(failed ? 1 : 0);

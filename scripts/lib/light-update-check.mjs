/**
 * 轻量更新在真实安装包里的检查：下载、下次启动生效、坏更新自动退回、站点停用。
 * 更新包由 CI 的另一个任务用一次性测试密钥构建（scripts/live-update/make-trial.mjs）。
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { waitForDatabaseReady } from "./zcode-cli-rust-desktop-app.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(what, check, timeoutMs = 90_000) {
  const end = Date.now() + timeoutMs;
  let last;
  while (Date.now() < end) {
    last = await Promise.resolve()
      .then(check)
      .catch((error) => void (last = error));
    if (last) return last;
    await sleep(300);
  }
  throw new Error(`timed out waiting for: ${what}`);
}

/** 假站点：只回答控制接口并提供更新文件。 */
export async function startControlSite(packagesDir) {
  const site = { answer: {}, asked: [], close: () => server.close() };
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname === "/api/v1/client/control") {
      site.asked.push(Object.fromEntries(url.searchParams));
      response.setHeader("content-type", "application/json");
      response.end(
        JSON.stringify({ disabled: [], agentNote: "", notices: [], live: null, stopped: [], ...site.answer }),
      );
      return;
    }
    const name = url.pathname.slice("/files/".length);
    const path = join(packagesDir, name);
    if (url.pathname.startsWith("/files/") && /^[\w.-]+$/.test(name) && existsSync(path)) {
      response.end(readFileSync(path));
      return;
    }
    response.statusCode = 404;
    response.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  site.origin = `http://127.0.0.1:${server.address().port}`;
  site.offer = (id) => {
    const file = (extension) => `${site.origin}/files/${id}.${extension}`;
    return {
      id,
      sequence: Number(id.split("-")[0]),
      manifestUrl: file("json"),
      signatureUrl: file("sig"),
      archiveUrl: file("dclive"),
    };
  };
  return site;
}

export function readLiveState(home) {
  const path = join(home || homedir(), ".deepcode", "live", "state.json");
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;
}

const runningId = (handle) =>
  handle.app.evaluate(() => globalThis.__DEEPCODE_LIVE__?.id ?? null);

/**
 * 应用自己重启后，新进程不再是我们的子进程，命令行也被它改写了；从调试端口问出主进程号再结束它。
 */
async function stopRestarted(port) {
  const { webSocketDebuggerUrl } = await fetch(`http://127.0.0.1:${port}/json/version`).then(
    (response) => response.json(),
  );
  const socket = new WebSocket(webSocketDebuggerUrl);
  const answer = await new Promise((resolve, reject) => {
    socket.onopen = () =>
      socket.send(JSON.stringify({ id: 1, method: "SystemInfo.getProcessInfo" }));
    socket.onmessage = ({ data }) => resolve(JSON.parse(data));
    socket.onerror = () => reject(new Error("the debugging port did not answer"));
  });
  socket.close();
  const main = answer.result.processInfo.find(({ type }) => type === "browser");
  process.kill(main.id);
  // 应用正常退出要几秒；在它释放单实例锁之前再打开，新进程会立刻退出。
  await until(
    "the restarted app to close",
    () => {
      try {
        process.kill(main.id, 0);
        return false;
      } catch {
        return true;
      }
    },
    20_000,
  ).catch(() => process.kill(main.id, "SIGKILL"));
  await sleep(2_000);
}

/**
 * @param launch 打开应用并返回 handle；每一步都是一次完整的“关闭再打开”。
 * @param check  记录结果：check(name, ok, detail)
 * @param whileRunning 更新正在运行时要做的检查（Agent、内置工具）
 */
export async function checkLightUpdates({ site, home, executable, env, launch, close, check, shot, whileRunning }) {
  const open = async () => {
    const handle = await launch();
    await waitForDatabaseReady(handle.page, { timeoutMs: 120_000 });
    return handle;
  };
  const active = () => readLiveState(home)?.active;

  // 1. 安装版本在运行，后台下载，界面提示已就绪。
  site.answer = { live: site.offer("901-good") };
  let handle = await open();
  const before = await runningId(handle);
  await until("the update to be installed", () => active()?.id === "901-good");
  const notice = handle.page.locator('[data-testid="remote-notice"]');
  const shown = await notice.waitFor({ timeout: 15_000 }).then(
    () => true,
    () => false,
  );
  await shot(handle.page, "light-update-ready");
  check("lightUpdate.downloads", before === null && shown, { runningBefore: before, shown });
  await close(handle);

  // 2. 再次打开：运行的是更新，而且证明了自己。
  handle = await open();
  const running = await runningId(handle);
  await until("the update to prove itself", () => active()?.proven === true, 30_000).catch(() => {});
  check("lightUpdate.runs", running === "901-good" && active()?.proven === true, {
    running,
    state: active(),
  });
  await whileRunning?.(handle);
  site.answer = { live: site.offer("902-crash") };
  await close(handle);

  // 3. 坏更新：安装后应用自己重启，回到上一个好的更新，用户不用做任何事。
  handle = await open();
  await until("the broken update to be installed", () => active()?.id === "902-crash");
  await close(handle);
  site.answer = {};
  const port = 40_000 + Math.floor(Math.random() * 9_000);
  spawn(
    executable,
    ["--no-sandbox", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", `--remote-debugging-port=${port}`],
    { env, stdio: "ignore" },
  ).unref();
  try {
    const page = await until("the app to come back by itself", async () => {
      const pages = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
      return pages.find((item) => item.type === "page" && /901-good/.test(item.url));
    });
    const state = readLiveState(home);
    const refused = state.refused.some(({ id, reason }) => id === "902-crash" && reason === "crashed");
    check("lightUpdate.brokenGoesBack", refused && state.active?.id === "901-good", {
      page: page.url.slice(-60),
      refused: state.refused,
    });
  } catch (error) {
    check("lightUpdate.brokenGoesBack", false, { error: error.message, state: readLiveState(home) });
  } finally {
    await stopRestarted(port).catch((error) => console.log(`could not stop: ${error.message}`));
  }

  // 4. 站点停用：下次打开就是安装版本。
  site.answer = { stopped: ["901-good"] };
  handle = await open();
  await until("the stop to arrive", () => active() === null, 30_000).catch(() => {});
  await close(handle);
  handle = await open();
  const after = await runningId(handle);
  check("lightUpdate.stops", after === null, { running: after });
  await close(handle);
}

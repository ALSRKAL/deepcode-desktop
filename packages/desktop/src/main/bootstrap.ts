import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { NO_LIVE_FLAG, chooseLiveVersion, refuseAfterCrash, type LiveBoot } from "../live/boot.js";
import { resolvePackagesFrom } from "../live/moduleHook.js";
import { setLiveRuntime } from "../live/runtime.js";
import { defaultLiveDir } from "../live/store.js";
import {
  consumeTopLevelCli,
  executeCliPlan,
  getDesktopUserArgv,
  resolveCliPlan,
} from "./cliDispatch.js";

declare const __ZCODE_PRODUCT_FLAVOR__: "production" | "preview";
declare const __ZCODE_VERSION__: string;
declare const __DEEPCODE_LIVE_PUBLIC_KEY__: string;

/** 轻量更新的任何问题都不能挡住安装版本启动。 */
function chooseLive(defaultApp: boolean): LiveBoot | null {
  const flag = process.argv.indexOf(NO_LIVE_FLAG);
  if (flag > 0) process.argv.splice(flag, 1);
  if (flag > 0 || defaultApp) return null;
  try {
    return chooseLiveVersion({
      liveDir: defaultLiveDir(),
      baseVersion: __ZCODE_VERSION__,
      publicKey: __DEEPCODE_LIVE_PUBLIC_KEY__,
      resourcesPath: (process as NodeJS.Process & { resourcesPath: string }).resourcesPath,
    });
  } catch (error) {
    process.stderr.write(`Light update skipped: ${String(error)}\n`);
    return null;
  }
}

async function startGui(defaultApp: boolean): Promise<void> {
  const live = chooseLive(defaultApp);
  if (!live) {
    await import("./gui.js");
    return;
  }
  resolvePackagesFrom(import.meta.url, live.root);
  setLiveRuntime({
    ...live,
    processEntry: join(dirname(fileURLToPath(import.meta.url)), "../live/process.js"),
  });
  try {
    await import(pathToFileURL(join(live.root, "out/main/gui.js")).href);
  } catch (error) {
    // main 可能已注册了一半的事件和 IPC，不能在同一进程里再加载安装版本；换一个新进程。
    process.stderr.write(`Light update ${live.id} could not start: ${String(error)}\n`);
    refuseAfterCrash(defaultLiveDir(), live.id);
    const [{ app }, { relaunchApp }] = await Promise.all([
      import("electron"),
      import("../live/relaunch.js"),
    ]);
    relaunchApp(app);
    app.exit(0);
  }
}

async function bootstrap(): Promise<void> {
  const defaultApp = (process as NodeJS.Process & { defaultApp?: boolean }).defaultApp === true;
  const routed = consumeTopLevelCli(getDesktopUserArgv(process.argv.slice(1), defaultApp));
  if (!routed.isCli) {
    await startGui(defaultApp);
    return;
  }

  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const plan = resolveCliPlan({
    argv: routed.argv,
    cwd: process.cwd(),
    env: process.env,
    platform: process.platform,
    isPackaged: !defaultApp,
    productFlavor: __ZCODE_PRODUCT_FLAVOR__,
    resourcesPath,
    bootstrapDir: dirname(fileURLToPath(import.meta.url)),
  });
  await executeCliPlan(plan, process.platform);
}

bootstrap().catch((error: unknown) => {
  process.stderr.write(
    `Desktop CLI bootstrap failed: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
});

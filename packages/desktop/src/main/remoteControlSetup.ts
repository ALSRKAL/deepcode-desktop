/** 把远程控制接到 Electron：IPC、窗口焦点、就绪判断与重启。 */
import { app, BrowserWindow, ipcMain } from "electron";
import { DEEPCODE_DEVICE_CREDENTIAL_KEY } from "@zcode/deepcode";
import { PlatformChannels, type RemoteControlView } from "@zcode/shared";
import { relaunchApp } from "../live/relaunch.js";
import { getLiveRuntime } from "../live/runtime.js";
import { defaultLiveDir } from "../live/store.js";
import { onLocalDatabaseStartupReady } from "./databaseStartupRelay.js";
import type { DeepCodeCredentialStore } from "./deepcodeAccount.js";
import { syncManagedContent } from "./managedContent.js";
import { createRemoteControl } from "./remoteControl.js";

declare const __DEEPCODE_LIVE_PUBLIC_KEY__: string;
declare const __DEEPCODE_CONTENT_PUBLIC_KEY__: string;

const CONTENT_SYNC_MS = 30 * 60_000;

export interface RemoteControlSetup {
  credentials: DeepCodeCredentialStore;
  webOrigin: string;
  dataDir: () => string;
  runningSessions: () => number;
  prepareQuit: () => Promise<void>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void };
}

function broadcast(view: RemoteControlView): void {
  for (const window of BrowserWindow.getAllWindows())
    if (!window.isDestroyed())
      window.webContents.send(PlatformChannels.DeepCodeRemoteControlChanged, view);
}

export function setupRemoteControl(setup: RemoteControlSetup): void {
  const { logger } = setup;
  const control = createRemoteControl({
    origin: setup.webOrigin,
    baseVersion: app.getVersion(),
    dataDir: setup.dataDir,
    liveDir: defaultLiveDir(),
    livePublicKey: __DEEPCODE_LIVE_PUBLIC_KEY__,
    running: getLiveRuntime(),
    deviceKey: () => setup.credentials.load(DEEPCODE_DEVICE_CREDENTIAL_KEY),
    broadcast,
    logger,
  });

  // 界面画出来、本地数据库也准备好，才算这个轻量更新能用。
  let windowReady = false;
  let storageReady = false;
  const settle = () => {
    if (windowReady && storageReady) control.ready();
  };
  onLocalDatabaseStartupReady(() => {
    storageReady = true;
    settle();
  });

  ipcMain.handle(PlatformChannels.DeepCodeGetRemoteControl, () => {
    if (!windowReady) {
      windowReady = true;
      settle();
    }
    return control.view();
  });
  ipcMain.handle(PlatformChannels.DeepCodeClaimGift, (_event, id: unknown) =>
    typeof id === "string" ? control.claimGift(id) : false,
  );
  ipcMain.handle(PlatformChannels.DeepCodeRestartForUpdate, async () => {
    if (setup.runningSessions() > 0) return "busy" as const;
    await setup.prepareQuit();
    relaunchApp(app);
    app.quit();
    return "restarting" as const;
  });

  app.on("browser-window-focus", () => control.onFocus());
  void control.start();

  const sync = () =>
    void syncManagedContent({
      credentials: setup.credentials,
      webOrigin: setup.webOrigin,
      dataDir: setup.dataDir,
      publicKey: __DEEPCODE_CONTENT_PUBLIC_KEY__,
      logger,
    });
  if (__DEEPCODE_CONTENT_PUBLIC_KEY__) {
    sync();
    setInterval(sync, CONTENT_SYNC_MS).unref();
  }
}

import type { App } from "electron";

/**
 * AppImage 里 execPath 指向本次挂载点，应用退出后就不存在了；必须重新打开 AppImage 文件本身。
 */
export function relaunchApp(app: Pick<App, "relaunch">, env = process.env): void {
  const appImage = process.platform === "linux" ? env.APPIMAGE : undefined;
  const args = process.argv.slice(1);
  app.relaunch(appImage ? { execPath: appImage, args } : { args });
}

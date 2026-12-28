import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ZCODE_USER_DATA_DIR_NAME } from "@zcode/shared";

interface MacTextDirectionApp {
  commandLine: { appendSwitch(name: string, value: string): void };
  getPreferredSystemLanguages?(): string[];
}

let nativeWindowsAreRtl = false;

/** 本次运行里 AppKit 与 Chromium 的窗口方向；启动后不能再改变。 */
export function areMacNativeWindowsRtl(): boolean {
  return nativeWindowsAreRtl;
}

function readSavedLocale(homePath: string): string | undefined {
  const settingsFile = join(homePath, ZCODE_USER_DATA_DIR_NAME, "v2", "setting.json");
  if (!existsSync(settingsFile)) return undefined;
  try {
    const locale = (JSON.parse(readFileSync(settingsFile, "utf-8")) as { locale?: unknown }).locale;
    return typeof locale === "string" && locale ? locale : undefined;
  } catch {
    return undefined;
  }
}

/**
 * macOS 的窗口方向必须与界面语言一致，否则红绿灯会出现在错误的一侧并盖住应用自己的按钮。
 *
 * 默认方向来自应用包的语言目录和系统语言，与用户在应用里选的语言无关：发行包曾经只有
 * ar.lproj，于是英文界面在所有 Mac 上也按从右到左排列；反过来，阿拉伯语系统上选英文界面同样会错。
 * Electron 只在 ready 之前读取这个开关，所以要在 main 进程最早期同步读取设置。
 */
export function applyMacTextDirectionBootstrap(
  app: MacTextDirectionApp,
  options: { platform?: NodeJS.Platform; homePath?: string } = {},
): void {
  if ((options.platform ?? process.platform) !== "darwin") return;
  const locale =
    readSavedLocale(options.homePath ?? homedir()) ?? app.getPreferredSystemLanguages?.()[0] ?? "";
  nativeWindowsAreRtl = locale.toLowerCase().startsWith("ar");
  app.commandLine.appendSwitch("force-ui-direction", nativeWindowsAreRtl ? "rtl" : "ltr");
}

import { nativeTheme, type BrowserWindow, type Point } from "electron";
import { PlatformChannels } from "@zcode/shared";
import { areMacNativeWindowsRtl } from "./desktopMacTextDirectionBootstrap.js";
import { resolveDesktopZoomFactorForLevel } from "./desktopZoom.js";

export const MACOS_TRAFFIC_LIGHT_BASE_POSITION = { x: 22, y: 23 } as const;
const MACOS_TRAFFIC_LIGHT_BASE_LEFT_PADDING_PX = 96;
const MACOS_TRAFFIC_LIGHT_POSITION_MOVEMENT_GAIN = 1.5;
export const WINDOWS_WINDOW_CONTROLS_BASE_RIGHT_PADDING_PX = 136;
export const WINDOWS_TITLE_BAR_HEIGHT_PX = 48;
const MACOS_TRAFFIC_LIGHT_MIN_POSITION_PX = 4;
const customWindowsControls = new WeakSet<BrowserWindow>();

/** 三个原生按钮的总宽度：macOS 26 起是 3×14 + 2×9，之前是 3×12 + 2×8。 */
function macTrafficLightGroupWidth(): number {
  const major = Number.parseInt(process.getSystemVersion?.() ?? "", 10);
  return major >= 26 ? 60 : 52;
}

/**
 * 红绿灯跟随界面方向：英文在左上角，阿拉伯语在右上角（与 macOS 阿拉伯语系统一致），
 * 也就是侧栏和顶部浮层预留空间的那一侧。
 *
 * Electron 的横坐标从窗口方向的起始边量起，所以窗口方向与界面方向一致时两种语言用同一个边距。
 * 只有运行中切换了语言方向才不一致（窗口方向启动后不可变），此时换算到另一侧并跟随窗口宽度，
 * 直到下次启动。
 */
let macWindowButtonsRtl = false;
const macWindowFollowers = new WeakSet<BrowserWindow>();

export function setMacWindowButtonsRtl(rtl: boolean, windows: readonly BrowserWindow[] = []) {
  macWindowButtonsRtl = rtl;
  if (process.platform !== "darwin") return;
  for (const win of windows) {
    if (!win.isDestroyed()) applyMacWindowButtonPosition(win, currentZoomLevelOf(win));
  }
}

export function resolveMacWindowButtonX(input: {
  windowWidth: number;
  uiRtl: boolean;
  nativeRtl: boolean;
  groupWidth: number;
}): number {
  if (input.uiRtl === input.nativeRtl) return MACOS_TRAFFIC_LIGHT_BASE_POSITION.x;
  return Math.max(
    MACOS_TRAFFIC_LIGHT_MIN_POSITION_PX,
    input.windowWidth - MACOS_TRAFFIC_LIGHT_BASE_POSITION.x - input.groupWidth,
  );
}

const lastZoomLevel = new WeakMap<BrowserWindow, number>();
function currentZoomLevelOf(win: BrowserWindow): number {
  return lastZoomLevel.get(win) ?? 0;
}

function applyMacWindowButtonPosition(win: BrowserWindow, zoomLevel: number) {
  // 全屏时按钮在系统自己的顶部条里，由 AppKit 布局；离开全屏后再应用。
  if (win.isFullScreen()) return;
  const base = resolveMacOSWindowButtonPositionForZoomLevel(zoomLevel);
  win.setWindowButtonPosition({
    x: resolveMacWindowButtonX({
      windowWidth: win.getBounds().width,
      uiRtl: macWindowButtonsRtl,
      nativeRtl: areMacNativeWindowsRtl(),
      groupWidth: macTrafficLightGroupWidth(),
    }),
    y: base.y,
  });
}

function followMacWindowChanges(win: BrowserWindow) {
  if (macWindowFollowers.has(win)) return;
  macWindowFollowers.add(win);
  const reapply = () => {
    if (!win.isDestroyed()) applyMacWindowButtonPosition(win, currentZoomLevelOf(win));
  };
  win.on("resize", () => {
    if (macWindowButtonsRtl !== areMacNativeWindowsRtl()) reapply();
  });
  win.on("leave-full-screen", reapply);
}

export function registerCustomWindowsControls(window: BrowserWindow) {
  customWindowsControls.add(window);
}

export function hasCustomWindowsControls(window: BrowserWindow) {
  return customWindowsControls.has(window);
}

function resolveMacOSWindowButtonPositionForZoomLevel(zoomLevel: number): Point {
  const zoomFactor = resolveDesktopZoomFactorForLevel(zoomLevel);
  const resolveVerticalPosition = (base: number) =>
    Math.max(
      MACOS_TRAFFIC_LIGHT_MIN_POSITION_PX,
      Math.round(base + (base * zoomFactor - base) * MACOS_TRAFFIC_LIGHT_POSITION_MOVEMENT_GAIN),
    );
  return {
    x: MACOS_TRAFFIC_LIGHT_BASE_POSITION.x,
    y: resolveVerticalPosition(MACOS_TRAFFIC_LIGHT_BASE_POSITION.y),
  };
}

function resolveMacOSWindowControlsOverlayMetricsForZoomLevel(zoomLevel: number) {
  const zoomFactor = resolveDesktopZoomFactorForLevel(zoomLevel);
  const buttonPosition = resolveMacOSWindowButtonPositionForZoomLevel(zoomLevel);
  return {
    buttonPosition,
    metrics: {
      leftPaddingPx: Math.round(MACOS_TRAFFIC_LIGHT_BASE_LEFT_PADDING_PX / zoomFactor),
    },
  };
}

function resolveWindowsTitleBarOverlayHeightForZoomLevel(zoomLevel: number) {
  return Math.round(WINDOWS_TITLE_BAR_HEIGHT_PX * resolveDesktopZoomFactorForLevel(zoomLevel));
}

function resolveWindowsWindowControlsOverlayMetricsForZoomLevel(zoomLevel: number) {
  return {
    // 原生按钮宽度不随页面缩放；固定 CSS 边距只适用于下面的自绘窗控分支。
    rightPaddingPx: Math.round(
      WINDOWS_WINDOW_CONTROLS_BASE_RIGHT_PADDING_PX / resolveDesktopZoomFactorForLevel(zoomLevel),
    ),
    titleBarHeightPx: resolveWindowsTitleBarOverlayHeightForZoomLevel(zoomLevel),
  };
}

export function buildWindowsTitleBarOverlayForZoomLevel(
  zoomLevel: number,
  theme: "light" | "dark",
) {
  return {
    color: "#00000000",
    symbolColor: theme === "dark" ? "#f5f5f5" : "#1f1f1f",
    height: resolveWindowsTitleBarOverlayHeightForZoomLevel(zoomLevel),
  };
}

export function syncWindowControlsOverlayForZoomLevel(
  targetWindow: BrowserWindow | null | undefined,
  zoomLevel: number,
) {
  if (!targetWindow || targetWindow.isDestroyed()) {
    return;
  }

  if (process.platform === "darwin") {
    const { metrics } = resolveMacOSWindowControlsOverlayMetricsForZoomLevel(zoomLevel);
    // 页面缩放会改变 renderer 顶部栏的视觉尺寸，但 macOS 原生红绿灯不会随页面缩放。
    // 每次缩放后按同一 zoom factor 调整原生按钮纵向位置；横向位置见
    // setMacWindowButtonsRtl。
    // 红绿灯自身宽度不随页面 zoom 变化，所以 renderer 的 CSS padding 要按 zoom factor 反向补偿。
    lastZoomLevel.set(targetWindow, zoomLevel);
    applyMacWindowButtonPosition(targetWindow, zoomLevel);
    followMacWindowChanges(targetWindow);
    targetWindow.webContents.send(PlatformChannels.WindowControlsOverlayChanged, metrics);
    return;
  }

  if (process.platform === "win32") {
    if (hasCustomWindowsControls(targetWindow)) {
      // 自绘按钮随页面缩放，安全区也使用固定 CSS 像素，不能再反向补偿原生按钮宽度。
      targetWindow.webContents.send(PlatformChannels.WindowControlsOverlayChanged, {
        rightPaddingPx: WINDOWS_WINDOW_CONTROLS_BASE_RIGHT_PADDING_PX,
      });
      return;
    }
    // Windows titleBarOverlay 的原生窗控不会跟 renderer 页面缩放自动同步。
    // 只同步高度会让右上角按钮和标题栏垂直尺寸一致，但固定 136px 安全区会被页面 zoom 一起放大，
    // 导致左侧按钮组和右侧窗控越拉越远；缩小时如果高度还被基线钳住，窗控也会提前停止变化。
    // 这里同时同步 overlay.height，并把 renderer 的右侧安全区按 zoomFactor 反向补偿，让两侧布局继续同频缩放。
    targetWindow.setTitleBarOverlay(
      buildWindowsTitleBarOverlayForZoomLevel(
        zoomLevel,
        nativeTheme.shouldUseDarkColors ? "dark" : "light",
      ),
    );
    targetWindow.webContents.send(
      PlatformChannels.WindowControlsOverlayChanged,
      resolveWindowsWindowControlsOverlayMetricsForZoomLevel(zoomLevel),
    );
  }
}

import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ nativeTheme: { shouldUseDarkColors: false } }));

const { MACOS_TRAFFIC_LIGHT_BASE_POSITION, resolveMacWindowButtonX } =
  await import("./desktopWindowButtonPosition.js");

const margin = MACOS_TRAFFIC_LIGHT_BASE_POSITION.x;
const base = { windowWidth: 1200, groupWidth: 60 };

/** Electron 从窗口方向的起始边量横坐标；换算成屏幕上按钮组的左边缘。 */
function leftEdgeOnScreen(uiRtl: boolean, nativeRtl: boolean): number {
  const x = resolveMacWindowButtonX({ ...base, uiRtl, nativeRtl });
  return nativeRtl ? base.windowWidth - base.groupWidth - x : x;
}

describe("macOS window buttons follow the UI direction", () => {
  it("sit at the top-left in English, whatever direction the native window has", () => {
    expect(leftEdgeOnScreen(false, false)).toBe(margin);
    expect(leftEdgeOnScreen(false, true)).toBe(margin);
  });

  it("sit at the top-right in Arabic, whatever direction the native window has", () => {
    const right = base.windowWidth - base.groupWidth - margin;
    expect(leftEdgeOnScreen(true, true)).toBe(right);
    expect(leftEdgeOnScreen(true, false)).toBe(right);
  });

  it("never go off the edge of a tiny window", () => {
    expect(
      resolveMacWindowButtonX({ windowWidth: 40, groupWidth: 60, uiRtl: true, nativeRtl: false }),
    ).toBeGreaterThanOrEqual(4);
  });
});

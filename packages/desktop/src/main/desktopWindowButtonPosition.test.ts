import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ nativeTheme: { shouldUseDarkColors: false } }));

const { MACOS_TRAFFIC_LIGHT_BASE_POSITION, resolveMacWindowButtonX } = await import(
  "./desktopWindowButtonPosition.js"
);

describe("macOS window buttons follow the UI direction", () => {
  it("stay at the system position in left-to-right UIs", () => {
    expect(resolveMacWindowButtonX(1200, false)).toBe(MACOS_TRAFFIC_LIGHT_BASE_POSITION.x);
  });

  it("are mirrored to the top-right in Arabic, keeping the same edge margin", () => {
    // 1200 - 22 (edge margin) - 52 (three buttons) = 1126
    expect(resolveMacWindowButtonX(1200, true)).toBe(1126);
    expect(resolveMacWindowButtonX(800, true)).toBe(726);
  });

  it("never go off the left edge on a tiny window", () => {
    expect(resolveMacWindowButtonX(40, true)).toBeGreaterThanOrEqual(4);
  });
});

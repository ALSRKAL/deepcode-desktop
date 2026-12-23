import { beforeEach, describe, expect, it, vi } from "vitest";

const electronApp = vi.hoisted(() => ({
  getPreferredSystemLanguages: vi.fn((): string[] => []),
  getLocale: vi.fn(() => "en-US"),
}));
vi.mock("electron", () => ({ app: electronApp, Menu: {}, BrowserWindow: {}, shell: {} }));

import { resolveSystemApplicationLocale } from "./desktopApplicationMenu.js";

describe("resolveSystemApplicationLocale", () => {
  beforeEach(() => electronApp.getPreferredSystemLanguages.mockReturnValue([]));

  it.each([
    ["ar-YE", "ar"],
    ["ar", "ar"],
    ["zh-Hans-CN", "zh-CN"],
    ["en-GB", "en-US"],
    ["fr-FR", "en-US"],
  ])("opens the app of a %s system in %s", (system, expected) => {
    electronApp.getPreferredSystemLanguages.mockReturnValue([system]);
    expect(resolveSystemApplicationLocale()).toBe(expected);
  });
});

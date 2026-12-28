import { describe, expect, it } from "vitest";
import { createSettingsPageConfig } from "@/settings/settingsPageConfig.js";

describe("settings sections", () => {
  it("lets people reach the Computer Use switch in the desktop app", () => {
    const desktop = JSON.stringify(createSettingsPageConfig({ isDesktop: true } as never));
    expect(desktop).toContain("computerUse");
  });
});

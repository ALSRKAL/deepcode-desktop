import { describe, expect, it } from "vitest";
import { WELCOME_VERSION } from "@/onboarding/welcomeFlowState.js";
import { shouldShowWhatsNew, WHATS_NEW_VERSION } from "./whatsNewState.js";

const show = (
  settings: { welcomeSeenVersion?: string; whatsNewSeenVersion?: string } | null,
  enabled = true,
) => shouldShowWhatsNew({ enabled, settings });

describe("what's new", () => {
  it("shows once after an update", () => {
    expect(show({ welcomeSeenVersion: WELCOME_VERSION })).toBe(true);
    expect(show({ welcomeSeenVersion: WELCOME_VERSION, whatsNewSeenVersion: "older" })).toBe(true);
    expect(
      show({ welcomeSeenVersion: WELCOME_VERSION, whatsNewSeenVersion: WHATS_NEW_VERSION }),
    ).toBe(false);
  });

  it("leaves new users to the welcome flow, and waits for the settings", () => {
    expect(show({})).toBe(false);
    expect(show(null)).toBe(false);
    expect(show({ welcomeSeenVersion: WELCOME_VERSION }, false)).toBe(false);
  });
});

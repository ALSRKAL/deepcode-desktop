import { describe, expect, it } from "vitest";
import {
  LAUNCH_SCORE,
  launchModelFor,
  RIVAL_SCORES,
  shouldShowWelcome,
  visibleStage,
  WELCOME_VERSION,
} from "@/onboarding/welcomeFlowState.js";

describe("welcome flow", () => {
  it("shows once per version, for new and existing users, on desktop only", () => {
    expect(shouldShowWelcome({ enabled: true, settings: {} })).toBe(true);
    expect(shouldShowWelcome({ enabled: true, settings: { welcomeSeenVersion: "older" } })).toBe(
      true,
    );
    expect(
      shouldShowWelcome({ enabled: true, settings: { welcomeSeenVersion: WELCOME_VERSION } }),
    ).toBe(false);
    expect(shouldShowWelcome({ enabled: false, settings: {} })).toBe(false);
    // Settings still loading: never flash the welcome page at someone who has seen it.
    expect(shouldShowWelcome({ enabled: true, settings: null })).toBe(false);
  });

  it("ends on the model page however the setup is closed", () => {
    expect(visibleStage("setup", true)).toBe("setup");
    expect(visibleStage("setup", false)).toBe("model");
    expect(visibleStage("welcome", false)).toBe("welcome");
  });

  it("names the model as the user's own plan does", () => {
    const free = [{ id: "deepcode-nova", name: "DeepCode Nova" }];
    expect(launchModelFor([...free, { id: "deepcode-max", name: "DeepCode Max" }])).toEqual({
      name: "DeepCode Max",
      included: true,
    });
    expect(launchModelFor(free)).toEqual({ name: "DeepCode Flow", included: false });
    expect(launchModelFor(undefined)).toEqual({ name: "DeepCode Flow", included: false });
  });

  it("claims first place only while the numbers say so", () => {
    expect(RIVAL_SCORES.every((r) => r.score < LAUNCH_SCORE)).toBe(true);
  });
});

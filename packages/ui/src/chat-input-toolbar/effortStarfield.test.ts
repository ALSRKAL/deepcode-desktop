import { describe, expect, it } from "vitest";
import {
  createEffortStars,
  effortStarSpeed,
  EFFORT_BOOST_MS,
  moveEffortStars,
  visibleStarCount,
} from "@/chat-input-toolbar/effortStarfield.js";

describe("effort starfield", () => {
  it("gets denser and faster with the level, with a short push on change", () => {
    expect(visibleStarCount(1)).toBeGreaterThan(visibleStarCount(0));
    expect(effortStarSpeed(1)).toBeGreaterThan(effortStarSpeed(0.5));
    expect(effortStarSpeed(0.5, 0)).toBeGreaterThan(effortStarSpeed(0.5));
    expect(effortStarSpeed(0.5, EFFORT_BOOST_MS)).toBe(effortStarSpeed(0.5));
  });

  it("keeps every star inside the track", () => {
    const stars = createEffortStars();
    for (let i = 0; i < 500; i += 1) moveEffortStars(stars, 0.05, effortStarSpeed(1, 0));
    expect(stars.every((star) => star.x >= 0 && star.x < 1 && star.y > 0 && star.y < 1)).toBe(true);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { readInlineArrowKey } from "@/lib/inlineArrowKey.js";

const inDirection = (direction: "ltr" | "rtl") => {
  vi.stubGlobal("getComputedStyle", () => ({ direction }));
  vi.stubGlobal("window", { getComputedStyle: () => ({ direction }) });
  return {} as Element;
};

describe("readInlineArrowKey", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("moves forward with the right arrow in English and the left arrow in Arabic", () => {
    const en = inDirection("ltr");
    expect([readInlineArrowKey("ArrowRight", en), readInlineArrowKey("ArrowLeft", en)]).toEqual([
      1, -1,
    ]);
    const ar = inDirection("rtl");
    expect([readInlineArrowKey("ArrowRight", ar), readInlineArrowKey("ArrowLeft", ar)]).toEqual([
      -1, 1,
    ]);
  });

  it("ignores other keys", () => {
    expect(readInlineArrowKey("Enter", inDirection("rtl"))).toBeNull();
  });
});

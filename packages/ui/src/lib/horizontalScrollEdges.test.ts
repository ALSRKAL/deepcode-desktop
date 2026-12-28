import { describe, expect, it } from "vitest";
import { readHorizontalScrollEdges } from "@/lib/horizontalScrollEdges.js";

const at = (scrollLeft: number) => ({ clientWidth: 100, scrollLeft, scrollWidth: 300 });

describe("horizontal scroll edges", () => {
  it("starts on the left in English and on the right in Arabic", () => {
    expect(readHorizontalScrollEdges(at(0), false)).toEqual({ left: false, right: true });
    expect(readHorizontalScrollEdges(at(0), true)).toEqual({ left: true, right: false });
  });

  it("ends on the other side", () => {
    expect(readHorizontalScrollEdges(at(200), false)).toEqual({ left: true, right: false });
    expect(readHorizontalScrollEdges(at(-200), true)).toEqual({ left: false, right: true });
  });

  it("shows both sides in the middle and none without overflow", () => {
    expect(readHorizontalScrollEdges(at(-90), true)).toEqual({ left: true, right: true });
    const fits = { clientWidth: 300, scrollLeft: 0, scrollWidth: 300 };
    expect(readHorizontalScrollEdges(fits, true)).toEqual({ left: false, right: false });
  });
});

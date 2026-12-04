import { describe, expect, it } from "vitest";

import { UIInsets } from "../../src/core/index.js";

function sides(insets: UIInsets): number[] {
  return [insets.left, insets.right, insets.top, insets.bottom];
}

describe("UIInsets", () => {
  it("reads one value, a pair, four values or an object", () => {
    expect(sides(new UIInsets())).toEqual([0, 0, 0, 0]);
    expect(sides(new UIInsets(5))).toEqual([5, 5, 5, 5]);
    expect(sides(new UIInsets([1, 2]))).toEqual([1, 1, 2, 2]);
    expect(sides(new UIInsets([1, 2, 3, 4]))).toEqual([1, 2, 3, 4]);
    expect(sides(new UIInsets({ horizontal: 3, vertical: 7 }))).toEqual([3, 3, 7, 7]);
    expect(sides(new UIInsets({ left: 1, right: 2, top: 3, bottom: 4 }))).toEqual([1, 2, 3, 4]);
  });

  it("counts a version only when a side changes", () => {
    const insets = new UIInsets(2);
    const version = insets.version;
    insets.set(2);
    insets.left = 2;
    expect(insets.version).toBe(version);
    insets.top = 4;
    insets.set([1, 1]);
    expect(insets.version).toBe(version + 2);
  });

  it("refuses negative and non-finite sides", () => {
    expect(() => new UIInsets(-1)).toThrow();
    expect(() => new UIInsets([1, Number.NaN])).toThrow();
    const insets = new UIInsets();
    expect(() => (insets.bottom = Number.POSITIVE_INFINITY)).toThrow();
    expect(sides(insets)).toEqual([0, 0, 0, 0]);
  });
});

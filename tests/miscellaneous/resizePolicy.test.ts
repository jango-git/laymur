import { describe, expect, it } from "vitest";

import type { UILayerOrientation, UIResizePolicy } from "../../src/core/index.js";
import {
  UIOrientation,
  UIResizePolicyCover,
  UIResizePolicyCross,
  UIResizePolicyCrossInverted,
  UIResizePolicyFit,
  UIResizePolicyFixedHeight,
  UIResizePolicyFixedWidth,
  UIResizePolicyNone,
} from "../../src/core/index.js";

const { HORIZONTAL, VERTICAL, SQUARE } = UIOrientation;

function layerSize(
  policy: UIResizePolicy,
  width: number,
  height: number,
  orientation: UILayerOrientation,
): [number, number] {
  const scale = policy.calculateScale(width, height, orientation);
  return [width * scale, height * scale];
}

describe("resize policies", () => {
  it("UIResizePolicyNone keeps one layer unit per pixel", () => {
    expect(layerSize(new UIResizePolicyNone(), 800, 600, HORIZONTAL)).toEqual([800, 600]);
  });

  it("UIResizePolicyFit makes the layer hold the whole rect", () => {
    const policy = new UIResizePolicyFit(1000, 1000);
    expect(layerSize(policy, 800, 400, HORIZONTAL)).toEqual([2000, 1000]);
    expect(layerSize(policy, 400, 800, VERTICAL)).toEqual([1000, 2000]);
  });

  it("UIResizePolicyCover makes the rect hold the whole layer", () => {
    const policy = new UIResizePolicyCover(1000, 1000);
    expect(layerSize(policy, 800, 400, HORIZONTAL)).toEqual([1000, 500]);
    expect(layerSize(policy, 400, 800, VERTICAL)).toEqual([500, 1000]);
  });

  it("UIResizePolicyFixedWidth fixes the width per orientation", () => {
    const policy = new UIResizePolicyFixedWidth(1920, 1080);
    expect(layerSize(policy, 800, 400, HORIZONTAL)[0]).toBe(1920);
    expect(layerSize(policy, 400, 800, VERTICAL)[0]).toBe(1080);
    expect(layerSize(policy, 500, 500, SQUARE)[0]).toBe(1080);
    policy.fixedWidthSquare = 1500;
    expect(layerSize(policy, 500, 500, SQUARE)[0]).toBe(1500);
  });

  it("UIResizePolicyFixedHeight fixes the height per orientation", () => {
    const policy = new UIResizePolicyFixedHeight(1080, 1920, 1400);
    expect(layerSize(policy, 800, 400, HORIZONTAL)[1]).toBe(1080);
    expect(layerSize(policy, 400, 800, VERTICAL)[1]).toBe(1920);
    expect(layerSize(policy, 500, 400, SQUARE)[1]).toBe(1400);
  });

  it("UIResizePolicyCross fixes the longer side", () => {
    const policy = new UIResizePolicyCross(1920, 1920);
    expect(layerSize(policy, 800, 400, HORIZONTAL)).toEqual([1920, 960]);
    expect(layerSize(policy, 400, 800, VERTICAL)).toEqual([960, 1920]);
    const square = new UIResizePolicyCross(1920, 1920, 1000);
    expect(layerSize(square, 400, 500, SQUARE)).toEqual([800, 1000]);
  });

  it("UIResizePolicyCrossInverted fixes the shorter side", () => {
    const policy = new UIResizePolicyCrossInverted(1080, 1080);
    expect(layerSize(policy, 800, 400, HORIZONTAL)).toEqual([2160, 1080]);
    expect(layerSize(policy, 400, 800, VERTICAL)).toEqual([1080, 2160]);
    const square = new UIResizePolicyCrossInverted(1080, 1080, 1000);
    expect(layerSize(square, 400, 500, SQUARE)).toEqual([1000, 1250]);
  });

  it("bump their version only when a parameter changes", () => {
    const policy = new UIResizePolicyFit(100, 100);
    const version = policy.version;
    policy.rectWidth = 100;
    expect(policy.version).toBe(version);
    policy.rectWidth = 200;
    expect(policy.version).toBe(version + 1);
  });

  it("refuse sizes that are not positive", () => {
    expect(() => new UIResizePolicyFit(0, 100)).toThrow();
    expect(() => new UIResizePolicyCross(100, -1)).toThrow();
    expect(() => new UIResizePolicyNone().calculateScale(0, 100)).toThrow();
    const policy = new UIResizePolicyFixedHeight(100, 100);
    expect(() => (policy.fixedHeightLandscape = Number.NaN)).toThrow();
  });
});

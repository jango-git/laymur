import { describe, expect, it } from "vitest";

import {
  UIHorizontalDistanceConstraint,
  UIHorizontalInterpolationConstraint,
  UIHorizontalProportionConstraint,
  UIVerticalDistanceConstraint,
  UIVerticalInterpolationConstraint,
  UIVerticalProportionConstraint,
  UIWidthConstraint,
} from "../../src/core/index.js";
import { createBox, createLayer } from "../helpers/elements.js";

describe("UIHorizontalDistanceConstraint and UIVerticalDistanceConstraint", () => {
  it("keep the distance from an anchor of a to an anchor of b", () => {
    const layer = createLayer();
    const a = createBox(layer, { x: 20, y: 30, width: 40, height: 60 });
    const b = createBox(layer, { width: 10, height: 10 });
    new UIHorizontalDistanceConstraint(a, b, { anchorA: 1, anchorB: 0, distance: 5 });
    new UIVerticalDistanceConstraint(a, b, { anchorA: 0.5, anchorB: 0.5, distance: -10 });
    layer.update(0);
    expect(b.x).toBe(a.oppositeX + 5);
    expect(b.centerY).toBe(a.centerY - 10);
    layer.destroy();
  });

  it("align centers by default", () => {
    const layer = createLayer();
    const b = createBox(layer, { width: 50, height: 20 });
    new UIHorizontalDistanceConstraint(layer, b);
    new UIVerticalDistanceConstraint(layer, b);
    layer.update(0);
    expect(b.centerX).toBe(layer.centerX);
    expect(b.centerY).toBe(layer.centerY);
    layer.destroy();
  });

  it("follow new anchors and distances", () => {
    const layer = createLayer();
    const a = createBox(layer, { x: 100, width: 40 });
    const b = createBox(layer, { width: 10 });
    const distance = new UIHorizontalDistanceConstraint(a, b);
    distance.anchorA = 0;
    distance.anchorB = 1;
    distance.distance = -3;
    layer.update(0);
    expect(b.oppositeX).toBe(97);
    layer.destroy();
  });

  it("refuse elements of different layers", () => {
    const first = createLayer();
    const second = createLayer();
    const a = createBox(first);
    const b = createBox(second);
    expect(() => new UIHorizontalDistanceConstraint(a, b)).toThrow();
    first.destroy();
    second.destroy();
  });

  it("refuse a distance that is not a number", () => {
    const layer = createLayer();
    const a = createBox(layer);
    const b = createBox(layer);
    expect(() => new UIVerticalDistanceConstraint(a, b, { distance: Number.NaN })).toThrow();
    layer.destroy();
  });
});

describe("UIHorizontalProportionConstraint and UIVerticalProportionConstraint", () => {
  it("make the size of b the size of a times the proportion", () => {
    const layer = createLayer();
    const a = createBox(layer, { width: 80, height: 50 });
    const b = createBox(layer);
    new UIWidthConstraint(a, { width: 80 });
    const horizontal = new UIHorizontalProportionConstraint(a, b, { proportion: 0.25 });
    new UIVerticalProportionConstraint(layer, b, { proportion: 0.5 });
    layer.update(0);
    expect(b.width).toBe(20);
    expect(b.height).toBe(layer.height / 2);
    horizontal.proportion = 2;
    layer.update(0);
    expect(b.width).toBe(160);
    layer.destroy();
  });

  it("refuse a proportion that is not positive", () => {
    const layer = createLayer();
    const a = createBox(layer);
    const b = createBox(layer);
    expect(() => new UIHorizontalProportionConstraint(a, b, { proportion: 0 })).toThrow();
    const proportion = new UIVerticalProportionConstraint(a, b);
    expect(() => (proportion.proportion = -2)).toThrow();
    layer.destroy();
  });
});

describe("UIHorizontalInterpolationConstraint and UIVerticalInterpolationConstraint", () => {
  it("put an anchor of c between anchors of a and b at t", () => {
    const layer = createLayer();
    const a = createBox(layer, { x: 0, y: 0, width: 10, height: 10 });
    const b = createBox(layer, { x: 100, y: 200, width: 10, height: 10 });
    const c = createBox(layer, { width: 4, height: 4 });
    const horizontal = new UIHorizontalInterpolationConstraint(a, b, c, {
      anchorA: 0,
      anchorB: 0,
      anchorC: 0,
      t: 0.25,
    });
    new UIVerticalInterpolationConstraint(a, b, c);
    layer.update(0);
    expect(c.x).toBe(25);
    expect(c.centerY).toBe(105);
    horizontal.t = 1;
    layer.update(0);
    expect(c.x).toBe(100);
    layer.destroy();
  });
});

import { describe, expect, it } from "vitest";

import {
  UIAspectConstraint,
  UIHeightConstraint,
  UIPriority,
  UIRelation,
  UIWidthConstraint,
} from "../../src/core/index.js";
import { createBox, createLayer } from "../helpers/elements.js";

describe("UIWidthConstraint and UIHeightConstraint", () => {
  it("set the size of the element", () => {
    const layer = createLayer();
    const box = createBox(layer);
    new UIWidthConstraint(box, { width: 120 });
    new UIHeightConstraint(box, { height: 30 });
    layer.update(0);
    expect(box.width).toBe(120);
    expect(box.height).toBe(30);
    layer.destroy();
  });

  it("apply a new size from the next update", () => {
    const layer = createLayer();
    const box = createBox(layer);
    const width = new UIWidthConstraint(box, { width: 120 });
    layer.update(0);
    width.width = 60;
    layer.update(0);
    expect(box.width).toBe(60);
    expect(width.width).toBe(60);
    layer.destroy();
  });

  it("free the size again once destroyed", () => {
    const layer = createLayer();
    const box = createBox(layer, { width: 40 });
    const width = new UIWidthConstraint(box, { width: 120 });
    layer.update(0);
    width.destroy();
    layer.update(0);
    expect(width.destroyed).toBe(true);
    expect(width.applied).toBe(false);
    expect(box.width).toBe(40);
    expect(() => (width.width = 10)).toThrow();
    layer.destroy();
  });

  it("keep a bound with LESS_THAN and GREATER_THAN", () => {
    const layer = createLayer();
    const box = createBox(layer, { width: 300 });
    new UIWidthConstraint(box, { width: 100, relation: UIRelation.LESS_THAN });
    layer.update(0);
    expect(box.width).toBe(100);
    const other = createBox(layer, { width: 20 });
    new UIWidthConstraint(other, { width: 50, relation: UIRelation.GREATER_THAN });
    layer.update(0);
    expect(other.width).toBe(50);
    const loose = createBox(layer, { width: 80 });
    new UIWidthConstraint(loose, { width: 100, relation: UIRelation.LESS_THAN });
    layer.update(0);
    expect(loose.width).toBe(80);
    layer.destroy();
  });

  it("give way to a stronger priority when they conflict", () => {
    const layer = createLayer();
    const box = createBox(layer);
    const weak = new UIWidthConstraint(box, { width: 100, priority: UIPriority.P2 });
    const strong = new UIWidthConstraint(box, { width: 50, priority: UIPriority.P1 });
    layer.update(0);
    expect(box.width).toBe(50);
    strong.priority = UIPriority.P3;
    layer.update(0);
    expect(box.width).toBe(100);
    expect(weak.applied).toBe(true);
    layer.destroy();
  });

  it("refuse a size that is not a number", () => {
    const layer = createLayer();
    const box = createBox(layer);
    expect(() => new UIWidthConstraint(box, { width: Number.NaN })).toThrow();
    const height = new UIHeightConstraint(box, { height: 10 });
    expect(() => (height.height = Number.POSITIVE_INFINITY)).toThrow();
    layer.destroy();
  });
});

describe("UIAspectConstraint", () => {
  it("keeps width divided by height", () => {
    const layer = createLayer();
    const box = createBox(layer);
    new UIWidthConstraint(box, { width: 120 });
    const aspect = new UIAspectConstraint(box, { aspect: 3 });
    layer.update(0);
    expect(box.height).toBe(40);
    aspect.aspect = 0.5;
    layer.update(0);
    expect(box.height).toBe(240);
    layer.destroy();
  });

  it("keeps the aspect the element has when none is given", () => {
    const layer = createLayer();
    const box = createBox(layer, { width: 40, height: 20 });
    const aspect = new UIAspectConstraint(box);
    new UIWidthConstraint(box, { width: 100 });
    layer.update(0);
    expect(aspect.aspect).toBe(2);
    expect(box.height).toBe(50);
    layer.destroy();
  });

  it("refuses an aspect that is not positive", () => {
    const layer = createLayer();
    const box = createBox(layer);
    expect(() => new UIAspectConstraint(box, { aspect: 0 })).toThrow();
    const aspect = new UIAspectConstraint(box, { aspect: 1 });
    expect(() => (aspect.aspect = -1)).toThrow();
    layer.destroy();
  });
});

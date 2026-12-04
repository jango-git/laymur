import { describe, expect, it } from "vitest";

import {
  UIConstraint2DBuilder,
  UICoverConstraintBuilder,
  UIFitConstraintBuilder,
  UIPriority,
} from "../../src/core/index.js";
import { createBox, createLayer } from "../helpers/elements.js";

describe("UIFitConstraintBuilder", () => {
  it("keeps the aspect of the element unless told not to", () => {
    const layer = createLayer({ width: 400, height: 200 });
    const box = createBox(layer, { width: 40, height: 10 });
    expect(UIFitConstraintBuilder.build(layer, box).activeAspectConstraint).toBeDefined();
    const free = UIFitConstraintBuilder.build(layer, box, { keepActiveAspect: false });
    expect(free.activeAspectConstraint).toBeUndefined();
    layer.destroy();
  });

  it("fits a wide element into the layer by its width, centered", () => {
    const layer = createLayer({ width: 400, height: 200 });
    const box = createBox(layer, { width: 40, height: 10 });
    UIFitConstraintBuilder.build(layer, box);
    layer.update(0);
    expect(box.width).toBeCloseTo(400, 6);
    expect(box.height).toBeCloseTo(100, 6);
    expect(box.centerX).toBeCloseTo(200, 6);
    expect(box.centerY).toBeCloseTo(100, 6);
    layer.destroy();
  });

  it("fits a tall element into the layer by its height", () => {
    const layer = createLayer({ width: 400, height: 200 });
    const box = createBox(layer, { width: 10, height: 10 });
    UIFitConstraintBuilder.build(layer, box);
    layer.update(0);
    expect(box.width).toBeCloseTo(200, 6);
    expect(box.height).toBeCloseTo(200, 6);
    layer.destroy();
  });

  it("puts the element at the anchors given", () => {
    const layer = createLayer({ width: 400, height: 200 });
    const box = createBox(layer, { width: 10, height: 10 });
    UIFitConstraintBuilder.build(layer, box, { anchorH: 0, anchorV: 1 });
    layer.update(0);
    expect(box.x).toBeCloseTo(0, 6);
    expect(box.oppositeY).toBeCloseTo(200, 6);
    layer.destroy();
  });

  it("refuses an anchor that is not a number", () => {
    const layer = createLayer();
    const box = createBox(layer);
    expect(() => UIFitConstraintBuilder.build(layer, box, { anchorH: Number.NaN })).toThrow();
    layer.destroy();
  });
});

describe("UICoverConstraintBuilder", () => {
  it("covers the layer with a tall element by its width", () => {
    const layer = createLayer({ width: 400, height: 200 });
    const box = createBox(layer, { width: 10, height: 10 });
    UICoverConstraintBuilder.build(layer, box);
    layer.update(0);
    expect(box.width).toBeCloseTo(400, 6);
    expect(box.height).toBeCloseTo(400, 6);
    expect(box.centerY).toBeCloseTo(100, 6);
    layer.destroy();
  });

  it("covers the layer with a wide element by its height", () => {
    const layer = createLayer({ width: 400, height: 200 });
    const box = createBox(layer, { width: 40, height: 10 });
    UICoverConstraintBuilder.build(layer, box);
    layer.update(0);
    expect(box.width).toBeCloseTo(800, 6);
    expect(box.height).toBeCloseTo(200, 6);
    expect(box.centerX).toBeCloseTo(200, 6);
    layer.destroy();
  });
});

describe("UIConstraint2DBuilder", () => {
  it("builds both axes from one value, a pair or an object", () => {
    const layer = createLayer();
    const a = createBox(layer, { x: 10, y: 20, width: 40, height: 40 });
    const b = createBox(layer);
    const size = UIConstraint2DBuilder.size(b, { size: [30, 60] });
    const distance = UIConstraint2DBuilder.distance(a, b, {
      anchorA: 0,
      anchorB: 0,
      distance: { h: 5, v: 7 },
    });
    layer.update(0);
    expect(size.h.width).toBe(30);
    expect(size.v.height).toBe(60);
    expect(b.width).toBe(30);
    expect(b.height).toBe(60);
    expect(b.x).toBe(15);
    expect(b.y).toBe(27);
    expect(distance.h.anchorA).toBe(0);
    expect(distance.v.anchorA).toBe(0);
    layer.destroy();
  });

  it("passes priorities per axis", () => {
    const layer = createLayer();
    const a = createBox(layer, { width: 100, height: 100 });
    const b = createBox(layer);
    const proportion = UIConstraint2DBuilder.proportion(a, b, {
      proportion: 0.5,
      priority: { h: UIPriority.P2 },
    });
    expect(proportion.h.priority).toBe(UIPriority.P2);
    expect(proportion.v.priority).toBe(UIPriority.P0);
    const c = createBox(layer);
    const interpolation = UIConstraint2DBuilder.interpolation(a, b, c, { t: [0.25, 0.75] });
    expect(interpolation.h.t).toBe(0.25);
    expect(interpolation.v.t).toBe(0.75);
    layer.destroy();
  });
});

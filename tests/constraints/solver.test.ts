import { describe, expect, it } from "vitest";

import type { UIConstraint } from "../../src/core/index.js";
import {
  UICustomConstraint,
  UIExpression,
  UIHorizontalProportionConstraint,
  UIOrientation,
  UIPriority,
  UIWidthConstraint,
} from "../../src/core/index.js";
import { createBox, createLayer } from "../helpers/elements.js";

describe("constraint orientation", () => {
  it("applies a constraint only in the orientations it is given", () => {
    const layer = createLayer({ width: 400, height: 200 });
    const box = createBox(layer, { width: 10 });
    const horizontal = new UIWidthConstraint(box, {
      width: 100,
      orientation: UIOrientation.HORIZONTAL,
    });
    const vertical = new UIWidthConstraint(box, {
      width: 50,
      orientation: UIOrientation.VERTICAL,
    });
    layer.update(0);
    expect(layer.orientation).toBe(UIOrientation.HORIZONTAL);
    expect(horizontal.enabled).toBe(true);
    expect(vertical.enabled).toBe(false);
    expect(box.width).toBe(100);
    layer.resize(200, 400);
    layer.update(0);
    expect(layer.orientation).toBe(UIOrientation.VERTICAL);
    expect(horizontal.applied).toBe(false);
    expect(box.width).toBe(50);
    layer.destroy();
  });

  it("counts a layer within the square aspect range as square", () => {
    const layer = createLayer({
      width: 400,
      height: 200,
      squareAspectRange: { min: 0.8, max: 1.25 },
    });
    const orientations: UIOrientation[] = [];
    layer.signalOrientationChanged.on((orientation) => orientations.push(orientation));
    const box = createBox(layer, { width: 10 });
    const square = new UIWidthConstraint(box, { width: 70, orientation: UIOrientation.SQUARE });
    layer.resize(220, 200);
    layer.update(0);
    expect(orientations).toEqual([UIOrientation.SQUARE]);
    expect(square.enabled).toBe(true);
    expect(box.width).toBe(70);
    layer.squareAspectRange = null;
    expect(layer.orientation).toBe(UIOrientation.HORIZONTAL);
    layer.destroy();
  });

  it("counts a layer as wide as high as vertical without a square range", () => {
    const layer = createLayer({ width: 300, height: 300 });
    expect(layer.orientation).toBe(UIOrientation.VERTICAL);
    layer.destroy();
  });

  it("shows the handlers of a turn the layout of the new orientation", () => {
    const layer = createLayer({ width: 800, height: 400 });
    const box = createBox(layer, { width: 10 });
    const widths: number[] = [];
    layer.signalResized.on(() => widths.push(box.width));
    layer.signalOrientationChanged.on(() => widths.push(box.width));
    new UIHorizontalProportionConstraint(layer, box, {
      proportion: 0.5,
      orientation: UIOrientation.HORIZONTAL,
    });
    new UIHorizontalProportionConstraint(layer, box, {
      proportion: 0.9,
      orientation: UIOrientation.VERTICAL,
    });
    expect(box.width).toBe(400);
    layer.resize(400, 800);
    expect(widths).toEqual([360, 360]);
    layer.destroy();
  });

  it("switches a constraint off when its orientation no longer includes the layer's", () => {
    const layer = createLayer({ width: 400, height: 200 });
    const box = createBox(layer, { width: 10 });
    const width = new UIWidthConstraint(box, { width: 100 });
    layer.update(0);
    width.orientation = UIOrientation.VERTICAL;
    layer.update(0);
    expect(box.width).toBe(10);
    layer.destroy();
  });
});

describe("constraint conflicts", () => {
  it("rejects the later of two conflicting required constraints and throws in development", () => {
    const layer = createLayer();
    const box = createBox(layer);
    const first = new UIWidthConstraint(box, { width: 100 });
    const second = new UIWidthConstraint(box, { width: 50, name: "narrow" });
    expect(() => box.width).toThrow(
      /UIWidthConstraint "narrow" \(conflicts with UIWidthConstraint\)/,
    );
    expect(first.applied).toBe(true);
    expect(second.applied).toBe(false);
    expect(box.width).toBe(100);
    layer.destroy();
  });

  it("applies a rejected constraint again once the conflict is gone", () => {
    const layer = createLayer();
    const box = createBox(layer);
    const first = new UIWidthConstraint(box, { width: 100 });
    const second = new UIWidthConstraint(box, { width: 50 });
    expect(() => box.width).toThrow();
    first.destroy();
    layer.update(0);
    expect(second.applied).toBe(true);
    expect(box.width).toBe(50);
    layer.destroy();
  });

  it("does not reject a weaker constraint that conflicts", () => {
    const layer = createLayer();
    const box = createBox(layer);
    new UIWidthConstraint(box, { width: 100 });
    const weak = new UIWidthConstraint(box, { width: 50, priority: UIPriority.P1 });
    layer.update(0);
    expect(weak.applied).toBe(true);
    expect(box.width).toBe(100);
    layer.destroy();
  });
});

describe("UICustomConstraint", () => {
  it("holds an equation over the variables of elements", () => {
    const layer = createLayer();
    const a = createBox(layer, { x: 10 });
    const b = createBox(layer);
    new UICustomConstraint(
      layer,
      new UIExpression(0, [
        [a.xVariable, 1],
        [b.xVariable, 1],
      ]),
      new UIExpression(100),
      { priority: UIPriority.P0 },
    );
    new UICustomConstraint(layer, new UIExpression(0, [[a.xVariable, 1]]), new UIExpression(30));
    layer.update(0);
    expect(a.x).toBe(30);
    expect(b.x).toBe(70);
    layer.destroy();
  });

  it("takes a new side of the equation", () => {
    const layer = createLayer();
    const a = createBox(layer);
    const custom = new UICustomConstraint(
      layer,
      new UIExpression(0, [[a.wVariable, 2]]),
      new UIExpression(40),
    );
    layer.update(0);
    expect(a.width).toBe(20);
    custom.setRHS(new UIExpression(100));
    layer.update(0);
    expect(a.width).toBe(50);
    custom.setLHS(new UIExpression(0, [[a.wVariable, 1]]));
    layer.update(0);
    expect(a.width).toBe(100);
    layer.destroy();
  });

  it("does not take a variable of another layer", () => {
    const layer = createLayer();
    const other = createLayer();
    const box = createBox(other);
    const lhs = new UIExpression(0, [[box.wVariable, 1]]);
    expect(() => new UICustomConstraint(layer, lhs, new UIExpression(40))).toThrow(/another layer/);
    expect(layer.constraintRegistry).toHaveLength(0);
    layer.destroy();
    other.destroy();
  });

  it("keeps its sides when the given expressions change later", () => {
    const layer = createLayer();
    const a = createBox(layer);
    const lhs = new UIExpression(0, [[a.wVariable, 1]]);
    const custom = new UICustomConstraint(layer, lhs, new UIExpression(40));
    lhs.multiply(2);
    custom.setRHS(new UIExpression(60));
    layer.update(0);
    expect(a.width).toBe(60);
    layer.destroy();
  });
});

describe("UILayer constraint registry", () => {
  it("reports an added constraint once it is ready", () => {
    const layer = createLayer();
    const box = createBox(layer, { width: 10 });
    const seen: unknown[] = [];
    layer.signalConstraintAdded.on((_layer, constraint) => {
      const { width, priority, applied } = constraint as UIWidthConstraint;
      seen.push([width, priority, applied, box.width]);
    });
    new UIWidthConstraint(box, { width: 40 });
    expect(seen).toEqual([[40, UIPriority.P0, true, 40]]);
    layer.destroy();
  });

  it("reports constraints added and removed", () => {
    const layer = createLayer();
    const box = createBox(layer);
    const added: UIConstraint[] = [];
    const removed: UIConstraint[] = [];
    layer.signalConstraintAdded.on((_layer, constraint) => added.push(constraint));
    layer.signalConstraintRemoved.on((_layer, constraint) => removed.push(constraint));
    const width = new UIWidthConstraint(box, { width: 10 });
    width.destroy();
    width.destroy();
    expect(added).toEqual([width]);
    expect(removed).toEqual([width]);
    layer.destroy();
  });

  it("destroys the constraints of a destroyed element", () => {
    const layer = createLayer();
    const box = createBox(layer);
    const width = new UIWidthConstraint(box, { width: 10 });
    box.destroy();
    expect(width.destroyed).toBe(true);
    layer.destroy();
  });
});

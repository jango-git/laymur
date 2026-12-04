import { describe, expect, it } from "vitest";

import {
  UIDummy,
  UIHorizontalDistanceConstraint,
  UIMode,
  UITextureLayer,
  UIWidthConstraint,
} from "../../src/core/index.js";

describe("UILayer.update", () => {
  it("places elements by their constraints without a renderer", () => {
    const layer = new UITextureLayer({ width: 400, height: 200 });
    const a = new UIDummy(layer, { x: 10, y: 20, width: 50, height: 50 });
    const b = new UIDummy(layer, { width: 30, height: 30 });
    new UIWidthConstraint(b, { width: 80 });
    new UIHorizontalDistanceConstraint(a, b, { anchorA: 1, anchorB: 0, distance: 15 });
    layer.update(0);
    expect(b.width).toBe(80);
    expect(b.x).toBe(a.oppositeX + 15);
    layer.destroy();
  });

  it("fires updating before synchronizing, and nothing for a hidden layer", () => {
    const layer = new UITextureLayer({ width: 100, height: 100 });
    const calls: unknown[] = [];
    layer.signalUpdating.on((deltaTime) => calls.push(["updating", deltaTime]));
    layer.signalSynchronizing.on(() => calls.push(["synchronizing"]));
    layer.update(0.5);
    expect(calls).toEqual([["updating", 0.5], ["synchronizing"]]);
    layer.mode = UIMode.HIDDEN;
    layer.update(0.5);
    expect(calls).toHaveLength(2);
    layer.destroy();
  });
});

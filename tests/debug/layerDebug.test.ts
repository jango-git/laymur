import type { Object3D } from "three";
import type { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { describe, expect, it } from "vitest";

import type { UILayer } from "../../src/core/index.js";
import {
  UIDummy,
  UIHeightConstraint,
  UITextureLayer,
  UIWidthConstraint,
} from "../../src/core/index.js";
import { UILayerDebug } from "../../src/debug/index.js";
import { contentObjects } from "../helpers/layers.js";

interface DrawnObject extends Object3D {
  isLineSegments2?: boolean;
  geometry?: { isInstancedBufferGeometry?: boolean };
}

function drawnObjects(layer: UILayer): DrawnObject[] {
  return (contentObjects(layer) as DrawnObject[]).filter(
    (child) => child.isLineSegments2 === true || child.geometry?.isInstancedBufferGeometry === true,
  );
}

describe("UILayerDebug", () => {
  it("draws every constraint and bounds in two objects", () => {
    const layer = new UITextureLayer({ width: 200, height: 200 });
    const element = new UIDummy(layer, { x: 10, y: 10, width: 50, height: 50 });
    new UIWidthConstraint(element, { width: 50 });
    new UIHeightConstraint(element, { height: 50 });
    const debug = new UILayerDebug(layer, { showBounds: true });
    layer.update(0);
    const objects = drawnObjects(layer);
    expect(objects).toHaveLength(2);
    const lines = objects.find((object) => object.isLineSegments2 === true) as LineSegments2;
    expect(lines.geometry.instanceCount).toBe(2 + 4 * layer.elementRegistry.length);
    debug.destroy();
    expect(drawnObjects(layer)).toHaveLength(0);
    layer.destroy();
  });

  it("redraws the layer only when what it shows changed", () => {
    const layer = new UITextureLayer({ width: 200, height: 200 });
    const element = new UIDummy(layer, { x: 10, y: 10, width: 50, height: 50 });
    const width = new UIWidthConstraint(element, { width: 50 });
    new UILayerDebug(layer);
    layer.update(0);
    let invalidations = 0;
    const invalidate = layer.invalidate.bind(layer);
    layer.invalidate = (): void => {
      invalidations++;
      invalidate();
    };
    layer.update(0);
    layer.update(0);
    expect(invalidations).toBe(0);
    width.width = 80;
    layer.update(0);
    expect(invalidations).toBeGreaterThan(0);
    layer.destroy();
  });
});

import type { Matrix4 } from "three";
import { Texture, Vector4 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { UIInsetsConfig, UITextureAtlasConfig, UITextureLayer } from "../../src/core/index.js";
import { UINineSlice, UINineSliceRegionMode } from "../../src/core/index.js";
import { createLayer } from "../helpers/elements.js";

/** Sprite of 100 by 100 pixels with the given trim on each side */
function sprite(left: number, right: number, top: number, bottom: number): UITextureAtlasConfig {
  const w = 100 - left - right;
  const h = 100 - top - bottom;
  return {
    texture: new Texture({ width: 256, height: 256 } as never),
    frame: { x: 0, y: 0, w, h },
    spriteSourceSize: { x: left, y: top, w, h },
    sourceSize: { w: 100, h: 100 },
  };
}

interface Axis {
  start: number;
  size: number;
  regions: [number, number];
  borders: [number, number];
}

/** Position on the element of a point of the untrimmed source, as the plane draws it */
function project(axis: Axis, point: number, trimStart: number, frame: number): number {
  const v = (point - trimStart) / frame;
  const [startRegion, endRegion] = axis.regions;
  const [startBorder, endBorder] = axis.borders;
  let u: number;
  if (v < startBorder) {
    u = (v / startBorder) * startRegion;
  } else if (v > 1 - endBorder) {
    u = 1 - ((1 - v) / endBorder) * endRegion;
  } else {
    const middle = (v - startBorder) / (1 - startBorder - endBorder);
    u = startRegion + middle * (1 - startRegion - endRegion);
  }
  return axis.start + u * axis.size;
}

/** Runs a frame of the layer and reads what the plane of the element was given so far */
function createProbe(layer: UITextureLayer): () => { x: Axis; y: Axis } {
  const transform = vi.spyOn(layer.sceneWrapper, "setTransform");
  const properties = vi.spyOn(layer.sceneWrapper, "setProperties");
  let matrix: Matrix4 | undefined;
  const borders = new Vector4();
  const regions = new Vector4();
  transform.mockImplementation((_handler, value) => {
    matrix = value.clone();
  });
  properties.mockImplementation((_handler, values) => {
    borders.copy((values["sliceBorders"] as Vector4 | undefined) ?? borders);
    regions.copy((values["sliceRegions"] as Vector4 | undefined) ?? regions);
  });
  return () => {
    layer.update(0);
    const e = (matrix as Matrix4).elements;
    return {
      x: {
        start: e[12],
        size: e[0],
        regions: [regions.x, regions.y],
        borders: [borders.x, borders.y],
      },
      y: {
        start: e[13],
        size: e[5],
        regions: [regions.w, regions.z],
        borders: [borders.w, borders.z],
      },
    };
  };
}

describe("UINineSlice", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["smaller than in the texture", 15],
    ["as large as in the texture", 30],
    ["larger than in the texture", 60],
  ])("draws trimmed corners %s as untrimmed ones", (_name, region) => {
    const layer = createLayer();
    const probe = createProbe(layer);
    new UINineSlice(layer, sprite(10, 20, 6, 12), {
      width: 400,
      height: 200,
      x: 0,
      y: 0,
      sliceBorders: 0.3,
      sliceRegions: region,
    });
    const { x, y } = probe();
    expect(x.start).toBeCloseTo((10 / 30) * region, 6);
    expect(x.start + x.size).toBeCloseTo(400 - (20 / 30) * region, 6);
    expect(project(x, 30, 10, 70)).toBeCloseTo(region, 6);
    expect(project(x, 70, 10, 70)).toBeCloseTo(400 - region, 6);
    expect(y.start).toBeCloseTo((12 / 30) * region, 6);
    expect(y.start + y.size).toBeCloseTo(200 - (6 / 30) * region, 6);
    expect(project(y, 30, 12, 82)).toBeCloseTo(region, 6);
    expect(project(y, 70, 12, 82)).toBeCloseTo(200 - region, 6);
    layer.destroy();
  });

  it("scales the trim beyond a corner as the middle", () => {
    const layer = createLayer();
    const probe = createProbe(layer);
    new UINineSlice(layer, sprite(40, 0, 0, 0), {
      width: 400,
      height: 200,
      sliceBorders: 0.2,
      sliceRegions: 20,
    });
    const { x } = probe();
    expect(x.start).toBeCloseTo(20 + (20 / 60) * 360, 6);
    expect(x.regions[0]).toBe(0);
    expect(x.borders[0]).toBe(0);
    expect(project(x, 80, 40, 60)).toBeCloseTo(380, 6);
    layer.destroy();
  });

  it("draws the same corners in both region modes", () => {
    const layer = createLayer();
    const probe = createProbe(layer);
    const options = { width: 400, height: 200, sliceBorders: 0.3 };
    const element = new UINineSlice(layer, sprite(10, 10, 10, 10), {
      ...options,
      sliceRegions: [40, 20],
    });
    const world = probe();
    element.regionMode = UINineSliceRegionMode.NORMALIZED;
    element.sliceRegions = 0.1;
    const normalized = probe();
    expect(normalized.x.start).toBeCloseTo(world.x.start, 6);
    expect(normalized.x.regions[0]).toBeCloseTo(world.x.regions[0], 6);
    expect(normalized.y.start).toBeCloseTo(world.y.start, 6);
    expect(normalized.y.regions[1]).toBeCloseTo(world.y.regions[1], 6);
    layer.destroy();
  });

  it.each<[string, UIInsetsConfig, number, number]>([
    ["width", 40, 0.5, 0.2],
    ["width with uneven sides", [60, 20, 40, 40], 0.75, 0.2],
  ])("shrinks every corner by one factor to fit the %s", (_name, sliceRegions, left, top) => {
    const layer = createLayer();
    const probe = createProbe(layer);
    new UINineSlice(layer, sprite(0, 0, 0, 0), {
      width: 40,
      height: 100,
      sliceBorders: 0.3,
      sliceRegions,
    });
    const { x, y } = probe();
    expect(x.regions[0]).toBeCloseTo(left, 6);
    expect(x.regions[0] + x.regions[1]).toBeCloseTo(1, 6);
    expect(y.regions[1]).toBeCloseTo(top, 6);
    layer.destroy();
  });

  it("moves the plane when the borders, the regions or the region mode change", () => {
    const layer = createLayer();
    const probe = createProbe(layer);
    const element = new UINineSlice(layer, sprite(10, 10, 10, 10), {
      width: 400,
      height: 200,
      sliceBorders: 0.2,
      sliceRegions: 20,
    });
    expect(probe().x.start).toBeCloseTo(10, 6);
    element.sliceRegions = 40;
    expect(probe().x.start).toBeCloseTo(20, 6);
    element.sliceBorders = 0.4;
    expect(probe().x.start).toBeCloseTo(10, 6);
    element.sliceRegions = 0.2;
    element.regionMode = UINineSliceRegionMode.NORMALIZED;
    expect(probe().x.start).toBeCloseTo(20, 6);
    layer.destroy();
  });

  it("follows a size change smaller than one unit", () => {
    const layer = createLayer();
    const probe = createProbe(layer);
    const element = new UINineSlice(layer, sprite(0, 0, 0, 0), {
      width: 0.6,
      height: 1,
      sliceBorders: 0.3,
      sliceRegions: 0.12,
    });
    expect(probe().x.regions[0]).toBeCloseTo(0.2, 6);
    element.width = 1.2;
    expect(probe().x.regions[0]).toBeCloseTo(0.1, 6);
    layer.destroy();
  });

  it("leaves the plane alone while nothing changes", () => {
    const layer = createLayer();
    const probe = createProbe(layer);
    new UINineSlice(layer, sprite(10, 10, 10, 10));
    probe();
    vi.mocked(layer.sceneWrapper.setTransform).mockClear();
    vi.mocked(layer.sceneWrapper.setProperties).mockClear();
    layer.update(0);
    expect(layer.sceneWrapper.setTransform).not.toHaveBeenCalled();
    expect(layer.sceneWrapper.setProperties).not.toHaveBeenCalled();
    layer.destroy();
  });
});

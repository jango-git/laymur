import { Texture, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import type { UITextureAtlasConfig } from "../../src/core/index.js";
import {
  UIImage,
  UIProgress,
  UIProgressMaskFunctionDirectional,
  UITextureView,
} from "../../src/core/index.js";
import { createLayer } from "../helpers/elements.js";

function imageTexture(width: number, height: number): Texture {
  return new Texture({ width, height } as never);
}

function atlasFrame(overrides: Partial<UITextureAtlasConfig> = {}): UITextureAtlasConfig {
  return {
    texture: imageTexture(256, 128),
    frame: { x: 32, y: 16, w: 40, h: 20 },
    spriteSourceSize: { x: 5, y: 10, w: 40, h: 20 },
    sourceSize: { w: 50, h: 40 },
    ...overrides,
  };
}

describe("UIImage", () => {
  it("takes the size of its texture unless given one", () => {
    const layer = createLayer();
    expect([new UIImage(layer, imageTexture(64, 32)).width]).toEqual([64]);
    const sized = new UIImage(layer, imageTexture(64, 32), { width: 10, height: 20 });
    expect([sized.width, sized.height]).toEqual([10, 20]);
    layer.destroy();
  });

  it("takes the untrimmed size of an atlas frame, divided by its scale", () => {
    const layer = createLayer();
    expect([
      new UIImage(layer, atlasFrame()).width,
      new UIImage(layer, atlasFrame()).height,
    ]).toEqual([50, 40]);
    const scaled = new UIImage(layer, atlasFrame({ scale: 2 }));
    expect([scaled.width, scaled.height]).toEqual([25, 20]);
    layer.destroy();
  });
});

describe("UITextureView", () => {
  it("gives the trim of an atlas frame on each side", () => {
    const view = new UITextureView(atlasFrame());
    expect({ ...view.trim }).toEqual({ left: 5, right: 5, top: 10, bottom: 10 });
    expect([view.trimmedWidth, view.trimmedHeight]).toEqual([40, 20]);
  });

  it("maps the unit square onto the frame in the atlas, with v up", () => {
    const view = new UITextureView(atlasFrame());
    const transform = view.calculateUVTransform();
    const bottomLeft = new Vector3(0, 0, 1).applyMatrix3(transform);
    const topRight = new Vector3(1, 1, 1).applyMatrix3(transform);
    expect(bottomLeft.x).toBeCloseTo(32 / 256, 9);
    expect(bottomLeft.y).toBeCloseTo((128 - 16 - 20) / 128, 9);
    expect(topRight.x).toBeCloseTo(72 / 256, 9);
    expect(topRight.y).toBeCloseTo((128 - 16) / 128, 9);
  });

  it("maps the unit square onto a rotated frame turned by a quarter", () => {
    const view = new UITextureView(atlasFrame({ rotated: true }));
    const transform = view.calculateUVTransform();
    const corners = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ].map(([u, v]) => new Vector3(u, v, 1).applyMatrix3(transform));
    const us = corners.map((corner) => corner.x);
    const vs = corners.map((corner) => corner.y);
    expect(Math.min(...us)).toBeCloseTo(32 / 256, 9);
    expect(Math.max(...us)).toBeCloseTo((32 + 20) / 256, 9);
    expect(Math.max(...vs)).toBeCloseTo((128 - 16) / 128, 9);
    expect(Math.min(...vs)).toBeCloseTo((128 - 16 - 40) / 128, 9);
    expect(corners[1].x).toBeCloseTo(corners[0].x, 9);
    expect(corners[1].y).not.toBeCloseTo(corners[0].y, 9);
    expect(corners[2].y).toBeCloseTo(corners[0].y, 9);
  });

  it("reports a change of size once", () => {
    const view = new UITextureView(imageTexture(10, 10));
    const sizes: number[][] = [];
    view.signalDimensionsChanged.on((width, height) => sizes.push([width, height]));
    view.set(imageTexture(10, 10));
    view.set(imageTexture(20, 30));
    expect(sizes).toEqual([[20, 30]]);
  });

  it("counts the versions of the texture, the UV transform and the trim apart", () => {
    const view = new UITextureView(atlasFrame());
    const texture = view.textureVersion;
    const uvTransform = view.uvTransformVersion;
    const trim = view.trimVersion;

    view.set(atlasFrame({ texture: view.texture, frame: { x: 0, y: 16, w: 40, h: 20 } }));
    expect(view.textureVersion).toBe(texture);
    expect(view.uvTransformVersion).toBeGreaterThan(uvTransform);
    expect(view.trimVersion).toBe(trim);

    view.set(atlasFrame({ texture: view.texture, spriteSourceSize: { x: 0, y: 0, w: 40, h: 20 } }));
    expect(view.textureVersion).toBe(texture);
    expect(view.trimVersion).toBeGreaterThan(trim);

    view.set(atlasFrame({ spriteSourceSize: { x: 0, y: 0, w: 40, h: 20 } }));
    expect(view.textureVersion).toBeGreaterThan(texture);
  });

  it("refuses an atlas frame of no size", () => {
    expect(() => new UITextureView(atlasFrame({ frame: { x: 0, y: 0, w: 0, h: 5 } }))).toThrow();
    expect(() => new UITextureView(atlasFrame({ sourceSize: { w: 5, h: -1 } }))).toThrow();
  });
});

describe("UIProgress", () => {
  it("clamps progress to 0..1 and refuses what is not a number", () => {
    const layer = createLayer();
    const progress = new UIProgress(layer, imageTexture(10, 10), { progress: 0.25 });
    expect(progress.progress).toBe(0.25);
    progress.progress = 2;
    expect(progress.progress).toBe(1);
    progress.progress = -1;
    expect(progress.progress).toBe(0);
    expect(() => (progress.progress = Number.NaN)).toThrow();
    layer.destroy();
  });

  it("counts a version of a directional fill when its direction is changed in place", () => {
    const fill = new UIProgressMaskFunctionDirectional({ x: 1, y: 0 });
    const version = fill.version;
    expect(fill.version).toBe(version);
    fill.direction.set(0, 3);
    expect(fill.version).toBeGreaterThan(version);
    expect([fill.direction.x, fill.direction.y]).toEqual([0, 1]);
  });

  it("is full by default", () => {
    const layer = createLayer();
    expect(new UIProgress(layer, imageTexture(10, 10)).progress).toBe(1);
    layer.destroy();
  });

  it("clamps progress given in the options", () => {
    const layer = createLayer();
    expect(new UIProgress(layer, imageTexture(10, 10), { progress: 3 }).progress).toBe(1);
    expect(() => new UIProgress(layer, imageTexture(10, 10), { progress: Number.NaN })).toThrow();
    layer.destroy();
  });
});

import type { Mesh, WebGLRenderer } from "three";
import { Texture } from "three";
import { describe, expect, it } from "vitest";

import type { UILayer } from "../../src/core/index.js";
import {
  UIColor,
  UIGraphics,
  UIImage,
  UIMode,
  UINineSlice,
  UIProgress,
  UIProgressMaskFunctionCircular,
  UIText,
} from "../../src/core/index.js";
import { createLayer } from "../helpers/elements.js";
import { contentObjects } from "../helpers/layers.js";

const RENDERER = new Proxy(
  {
    domElement: new EventTarget(),
    capabilities: { maxTextureSize: 4096 },
    getPixelRatio: () => 1,
    getContext: () => ({ isContextLost: () => false }),
    getRenderTarget: () => null,
  },
  { get: (target, key) => (key in target ? Reflect.get(target, key) : () => undefined) },
) as unknown as WebGLRenderer;

function countDrawCalls(layer: UILayer): number {
  layer.render(RENDERER, 0);
  return contentObjects(layer).filter(
    (object) => (object as Partial<Mesh>).isMesh === true && object.visible,
  ).length;
}

describe("Elements with a fully transparent color", () => {
  it.each([
    ["UIImage", (layer: UILayer) => new UIImage(layer, new Texture())],
    ["UINineSlice", (layer: UILayer) => new UINineSlice(layer, new Texture())],
    ["UIProgress", (layer: UILayer) => new UIProgress(layer, new Texture())],
    ["UIText", (layer: UILayer) => new UIText(layer, "AMMO")],
    ["UIGraphics", (layer: UILayer) => new UIGraphics(layer, { width: 10, height: 10 })],
  ])("%s takes no draw call until it shows", (_name, create) => {
    const layer = createLayer();
    const element = create(layer);
    expect(countDrawCalls(layer)).toBe(1);
    element.color.a = 0;
    expect(countDrawCalls(layer)).toBe(0);
    element.color.a = 0.01;
    expect(countDrawCalls(layer)).toBe(1);
    layer.destroy();
  });

  it("takes no draw call when created transparent", () => {
    const layer = createLayer();
    const image = new UIImage(layer, new Texture(), { color: new UIColor(0xffffff, 0) });
    expect(countDrawCalls(layer)).toBe(0);
    image.color.a = 1;
    expect(countDrawCalls(layer)).toBe(1);
    layer.destroy();
  });

  it("stays hidden by its mode", () => {
    const layer = createLayer();
    const image = new UIImage(layer, new Texture(), { mode: UIMode.HIDDEN });
    image.color.a = 0;
    countDrawCalls(layer);
    image.color.a = 1;
    expect(countDrawCalls(layer)).toBe(0);
    image.mode = UIMode.VISIBLE;
    expect(countDrawCalls(layer)).toBe(1);
    image.color.a = 0;
    image.mode = UIMode.HIDDEN;
    image.mode = UIMode.INTERACTIVE;
    expect(countDrawCalls(layer)).toBe(0);
    expect(image.mode).toBe(UIMode.INTERACTIVE);
    layer.destroy();
  });

  it("shows when the color and the mask function of a progress change together", () => {
    const layer = createLayer();
    const progress = new UIProgress(layer, new Texture());
    progress.color.a = 0;
    expect(countDrawCalls(layer)).toBe(0);
    progress.color.a = 1;
    progress.maskFunction = new UIProgressMaskFunctionCircular();
    expect(countDrawCalls(layer)).toBe(1);
    layer.destroy();
  });
});

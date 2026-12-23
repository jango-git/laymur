import type { Mesh, ShaderMaterial, WebGLRenderer } from "three";
import { Texture } from "three";
import { describe, expect, it } from "vitest";

import type { UILayer } from "../../src/core/index.js";
import { UIImage, UIMode, UITextureMask, UIWidthConstraint } from "../../src/core/index.js";
import { createBox, createLayer } from "../helpers/elements.js";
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

/** Fragment shaders the layer draws a frame with */
function renderShaders(layer: UILayer): string[] {
  layer.render(RENDERER, 0);
  return contentObjects(layer)
    .filter((object) => (object as Partial<Mesh>).isMesh === true && object.visible)
    .map((object) => ((object as Mesh).material as ShaderMaterial).fragmentShader);
}

describe("mask of an element", () => {
  it("is drawn from the next frame and is gone from the frame after it is taken off", () => {
    const layer = createLayer();
    const image = new UIImage(layer, new Texture());
    const plain = renderShaders(layer);
    image.mask = new UITextureMask(createBox(layer), new Texture());
    const masked = renderShaders(layer);
    expect(masked).toHaveLength(1);
    expect(masked).not.toEqual(plain);
    image.mask = null;
    expect(renderShaders(layer)).toEqual(plain);
  });

  it("is on an element shown after the mask was set", () => {
    const layer = createLayer();
    const image = new UIImage(layer, new Texture());
    const plain = renderShaders(layer);
    image.mode = UIMode.HIDDEN;
    image.mask = new UITextureMask(createBox(layer), new Texture());
    renderShaders(layer);
    image.mode = UIMode.VISIBLE;
    const masked = renderShaders(layer);
    expect(masked).toHaveLength(1);
    expect(masked).not.toEqual(plain);
  });

  it("can be set while the layout is not finished", () => {
    const layer = createLayer();
    const source = createBox(layer);
    const image = new UIImage(layer, new Texture());
    new UIWidthConstraint(source, { width: 10 });
    const replaced = new UIWidthConstraint(source, { width: 20 });
    expect(() => (image.mask = new UITextureMask(source, new Texture()))).not.toThrow();
    replaced.destroy();
    expect(() => renderShaders(layer)).not.toThrow();
  });
});

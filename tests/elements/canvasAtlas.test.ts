import type { Mesh, ShaderMaterial, WebGLRenderer } from "three";
import { Texture, Vector2 } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { UILayer } from "../../src/core/index.js";
import { UICanvasAtlas, UIGraphics, UIImage, UIText } from "../../src/core/index.js";
import { createLayer } from "../helpers/elements.js";
import { contentObjects, versionOf } from "../helpers/layers.js";

const support = vi.hoisted(() => ({ webgl2: true }));

vi.mock("../../src/core/miscellaneous/webglCapabilities.js", () => ({
  checkWebGL2Support: (): boolean => support.webgl2,
  checkOffscreenCanvasSupport: (): boolean => false,
  checkSRGBSupport: (): boolean => true,
}));

interface Upload {
  destination: Texture;
  width: number;
  height: number;
  x: number;
  y: number;
}

/** A renderer that draws nothing and records the uploads into parts of textures */
function createRenderer(uploads: Upload[]): WebGLRenderer {
  const upload = (position: Vector2, source: Texture, destination: Texture): void => {
    const { width, height } = source.image as { width: number; height: number };
    uploads.push({ destination, width, height, x: position.x, y: position.y });
  };
  const renderer: unknown = new Proxy(
    {
      domElement: new EventTarget(),
      capabilities: { maxTextureSize: 4096 },
      getContext: () => ({ isContextLost: () => false }),
      getRenderTarget: () => null,
      copyTextureToTexture: (...args: unknown[]): void => {
        if (args[0] instanceof Vector2) {
          upload(args[0], args[1] as Texture, args[2] as Texture);
        } else {
          upload(args[3] as Vector2, args[0] as Texture, args[1] as Texture);
        }
      },
    },
    { get: (target, key) => (key in target ? Reflect.get(target, key) : () => undefined) },
  );
  return renderer as WebGLRenderer;
}

/** Textures of the planes of a layer, one per draw call, from the bottom one */
function drawnTextures(layer: UILayer): Texture[] {
  return contentObjects(layer)
    .filter((object) => (object as Partial<Mesh>).isMesh === true && object.visible)
    .sort((a, b) => a.renderOrder - b.renderOrder)
    .map((object) => {
      const { uniforms } = (object as Mesh).material as ShaderMaterial;
      return uniforms.p_texture.value as Texture;
    });
}

describe("UICanvasAtlas", () => {
  let uploads: Upload[];
  let renderer: WebGLRenderer;

  beforeEach(() => {
    support.webgl2 = true;
    uploads = [];
    renderer = createRenderer(uploads);
  });

  it("draws texts and graphics of one atlas in one call", () => {
    const layer = createLayer();
    const atlas = new UICanvasAtlas();
    new UIText(layer, "AMMO", { atlas });
    new UIGraphics(layer, { atlas, width: 40, height: 20 });
    new UIText(layer, "HEALTH", { atlas });
    layer.render(renderer, 0);
    expect(drawnTextures(layer)).toHaveLength(1);
    expect(uploads).toHaveLength(3);
    layer.destroy();
  });

  it("gives an element without an atlas a texture of its own", () => {
    const layer = createLayer();
    const text = new UIText(layer, "AMMO");
    new UIText(layer, "HEALTH");
    layer.render(renderer, 0);
    expect(text.atlas).toBeNull();
    expect(drawnTextures(layer)).toHaveLength(2);
    expect(uploads).toHaveLength(0);
    layer.destroy();
  });

  it("splits the batch at an element drawn in between", () => {
    const layer = createLayer();
    const atlas = new UICanvasAtlas();
    new UIText(layer, "AMMO", { atlas });
    new UIImage(layer, new Texture());
    new UIText(layer, "HEALTH", { atlas });
    layer.render(renderer, 0);
    expect(drawnTextures(layer)).toHaveLength(3);
    layer.destroy();
  });

  it("keeps content redrawn often in textures of its own", () => {
    const layer = createLayer();
    const atlas = new UICanvasAtlas();
    new UIText(layer, "AMMO", { atlas });
    new UIText(layer, "0:12", { atlas, frequentRedraw: true });
    new UIGraphics(layer, { atlas, frequentRedraw: true, width: 40, height: 20 });
    layer.render(renderer, 0);
    expect(new Set(drawnTextures(layer)).size).toBe(2);
    expect(drawnTextures(layer)).toHaveLength(2);
    layer.destroy();
  });

  it("uploads only the element whose content changed", () => {
    const layer = createLayer();
    const atlas = new UICanvasAtlas();
    const count = new UIText(layer, "10", { atlas, reserve: "000" });
    new UIText(layer, "HEALTH", { atlas });
    layer.render(renderer, 0);
    layer.render(renderer, 0);
    expect(uploads).toHaveLength(2);
    const before = uploads[0];

    count.content = "9";
    const version = versionOf(layer);
    layer.render(renderer, 0);
    expect(uploads).toHaveLength(3);
    expect(uploads[2]).toEqual(before);
    expect(versionOf(layer)).toBeGreaterThan(version);
    layer.destroy();
  });

  it("stays in one call while the elements grow and more are added", () => {
    const layer = createLayer();
    const atlas = new UICanvasAtlas();
    const texts = [new UIText(layer, "A", { atlas })];
    for (let i = 0; i < 40; i++) {
      texts.push(new UIText(layer, "LABEL ".repeat(1 + (i % 5)), { atlas }));
      texts[i].content = `GROWN ${i}`;
      layer.render(renderer, 0);
      expect(drawnTextures(layer)).toHaveLength(1);
    }
    layer.destroy();
  });

  it("keeps a layer in one call when its page is full and another one has room", () => {
    const atlas = new UICanvasAtlas();
    const roomy = createLayer();
    const full = createLayer();
    new UIText(full, "A", { atlas });
    full.render(renderer, 0);
    const fillers = Array.from(
      { length: 60 },
      (_, i) => new UIText(roomy, `FILLER ${i}`, { atlas }),
    );
    roomy.render(renderer, 0);
    for (const filler of fillers.slice(1)) {
      filler.destroy();
    }
    for (let i = 0; i < 40; i++) {
      new UIText(full, `ADDED ${i}`, { atlas });
      full.render(renderer, 0);
      expect(drawnTextures(full)).toHaveLength(1);
    }
    roomy.destroy();
    full.destroy();
  });

  it("does not move the elements of another layer", () => {
    const atlas = new UICanvasAtlas();
    const first = createLayer();
    const second = createLayer();
    new UIText(first, "FIRST", { atlas });
    first.render(renderer, 0);
    const [texture] = drawnTextures(first);
    const version = versionOf(first);
    for (let i = 0; i < 60; i++) {
      new UIText(second, `LONG LABEL ${i}`, { atlas });
    }
    second.render(renderer, 0);
    expect(drawnTextures(first)).toEqual([texture]);
    expect(versionOf(first)).toBe(version);
    first.destroy();
    second.destroy();
  });

  it("gives large content a texture as large as it", () => {
    const layer = createLayer();
    const atlas = new UICanvasAtlas();
    new UIGraphics(layer, { atlas, width: 1500, height: 1200 });
    layer.render(renderer, 0);
    const { destination, width, height } = uploads[0];
    expect(destination.image).toMatchObject({ width, height });
    layer.destroy();
  });

  it("serves new elements after the last one is destroyed", () => {
    const layer = createLayer();
    const atlas = new UICanvasAtlas();
    const text = new UIText(layer, "AMMO", { atlas });
    layer.render(renderer, 0);
    text.destroy();
    layer.render(renderer, 0);
    new UIText(layer, "HEALTH", { atlas });
    layer.render(renderer, 0);
    expect(uploads).toHaveLength(2);
    expect(uploads[1].destination).not.toBe(uploads[0].destination);
    layer.destroy();
  });

  it("draws the elements again after a lost context", () => {
    const layer = createLayer();
    const atlas = new UICanvasAtlas();
    new UIText(layer, "AMMO", { atlas });
    new UIText(layer, "HEALTH", { atlas });
    layer.render(renderer, 0);
    renderer.domElement.dispatchEvent(new Event("webglcontextlost"));
    renderer.domElement.dispatchEvent(new Event("webglcontextrestored"));
    layer.render(renderer, 0);
    expect(uploads).toHaveLength(4);
    layer.destroy();
  });

  it("refuses layers drawn with different renderers", () => {
    const atlas = new UICanvasAtlas();
    const first = createLayer();
    const second = createLayer();
    new UIText(first, "FIRST", { atlas });
    new UIText(second, "SECOND", { atlas });
    first.render(renderer, 0);
    expect(() => {
      second.render(createRenderer([]), 0);
    }).toThrow("different renderers");
    first.destroy();
    second.destroy();
  });

  it("keeps textures apart without WebGL2", () => {
    support.webgl2 = false;
    const layer = createLayer();
    const atlas = new UICanvasAtlas();
    new UIText(layer, "AMMO", { atlas });
    new UIText(layer, "HEALTH", { atlas });
    layer.render(renderer, 0);
    expect(drawnTextures(layer)).toHaveLength(2);
    expect(uploads).toHaveLength(0);
    layer.destroy();
  });
});

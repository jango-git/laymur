import { Mesh, MeshBasicMaterial, PlaneGeometry, Ray, Texture, Vector2, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import {
  UIMode,
  UIObjectElement,
  UIObjectFitMode,
  UIShapeMask,
  UITextureLayer,
  UITextureMask,
  UIWorldLayer,
} from "../../src/core/index.js";

describe("UIWorldLayer", () => {
  it("brings a ray through a projected layer point back to that point", () => {
    const layer = new UIWorldLayer({ width: 300, height: 150, worldWidth: 2 });
    layer.object.position.set(1, 2, 3);
    layer.object.rotation.set(0.3, -0.5, 0.1);
    layer.object.updateMatrixWorld(true);
    const point = layer.projectLayerPosition(new Vector2(75, 100));
    const origin = new Vector3(0, 0, 10);
    const hit = layer.intersectRay(new Ray(origin, point.clone().sub(origin).normalize()));
    expect(hit).not.toBeNull();
    expect(hit!.x).toBeCloseTo(75, 6);
    expect(hit!.y).toBeCloseTo(100, 6);
    expect(layer.worldHeight).toBe(1);
    layer.destroy();
  });

  it("places its content in the object and takes it out on destroy", () => {
    const layer = new UIWorldLayer({ width: 200, height: 100, worldWidth: 4 });
    expect(layer.sceneWrapper.content.parent?.parent).toBe(layer.object);
    layer.destroy();
    expect(layer.object.children).toHaveLength(0);
  });

  it("leaves its content out of the scene draw while hidden", () => {
    const layer = new UIWorldLayer({ width: 100, height: 100, worldWidth: 2 });
    const holder = layer.sceneWrapper.content.parent!;
    expect(holder.visible).toBe(true);
    layer.mode = UIMode.HIDDEN;
    expect(holder.visible).toBe(false);
    layer.mode = UIMode.VISIBLE;
    expect(holder.visible).toBe(true);
    layer.destroy();
  });
});

describe("UIObjectElement", () => {
  it("maps its content rectangle onto its box", () => {
    const layer = new UITextureLayer({ width: 400, height: 400 });
    const mesh = new Mesh(new PlaneGeometry(2, 1).translate(1, 0.5, 0), new MeshBasicMaterial());
    const element = new UIObjectElement(layer, mesh, {
      x: 100,
      y: 50,
      width: 200,
      height: 200,
      fitMode: UIObjectFitMode.CONTAIN,
    });
    expect({ ...element.contentRect }).toEqual({ x: 0, y: 0, width: 2, height: 1 });
    layer.update(0);
    const corner = new Vector3(2, 1, 0).applyMatrix4(mesh.parent!.matrix);
    expect(corner.x).toBeCloseTo(300, 6);
    expect(corner.y).toBeCloseTo(200, 6);
    const origin = new Vector3(0, 0, 0).applyMatrix4(mesh.parent!.matrix);
    expect(origin.y).toBeCloseTo(100, 6);
    element.destroy();
    expect(mesh.parent).toBeNull();
    layer.destroy();
  });

  it("takes a shape mask and refuses a texture mask", () => {
    const layer = new UITextureLayer({ width: 100, height: 100 });
    const element = new UIObjectElement(
      layer,
      new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ transparent: true })),
    );
    element.mask = new UIShapeMask(layer);
    layer.update(0);
    expect(() => (element.mask = new UITextureMask(layer, new Texture()))).toThrow(/UIShapeMask/);
    layer.destroy();
  });
});

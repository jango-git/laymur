import type { ShaderMaterial } from "three";
import { Mesh, MeshBasicMaterial, PlaneGeometry, Texture } from "three";
import { describe, expect, it } from "vitest";

import type { UILayer } from "../../src/core/index.js";
import {
  UIImage,
  UIMode,
  UIObjectElement,
  UITextureLayer,
  UITextureLayerMaterial,
  UIWorldLayer,
} from "../../src/core/index.js";
import { compileShader, contentObjects, versionOf } from "../helpers/layers.js";

function planeMaterials(layer: UILayer): ShaderMaterial[] {
  const materials: ShaderMaterial[] = [];
  for (const child of contentObjects(layer)) {
    const material = (child as Mesh).material as ShaderMaterial | undefined;
    if ((child as Mesh).isMesh && material?.uniforms?.laymurLayerOpacity !== undefined) {
      materials.push(material);
    }
  }
  return materials;
}

describe("layer opacity", () => {
  it("is read by every plane of the layer", () => {
    const layer = new UIWorldLayer({ width: 100, height: 100, opacity: 0.25 });
    new UIImage(layer, new Texture(), { width: 10, height: 10 });
    new UIImage(layer, new Texture(), { width: 10, height: 10, zIndex: 5 });
    layer.update(0);
    const materials = planeMaterials(layer);
    expect(materials.length).toBeGreaterThan(0);
    for (const material of materials) {
      expect(material.uniforms.laymurLayerOpacity.value).toBe(0.25);
      expect(material.fragmentShader).toMatch(/diffuseColor\.a \*= laymurLayerOpacity;/);
    }
    layer.opacity = 0.75;
    for (const material of planeMaterials(layer)) {
      expect(material.uniforms.laymurLayerOpacity.value).toBe(0.75);
    }
    layer.destroy();
  });

  it("counts as a change of content only when it changes", () => {
    const layer = new UITextureLayer({ width: 100, height: 100 });
    const version = versionOf(layer);
    layer.opacity = 0.5;
    expect(versionOf(layer)).toBeGreaterThan(version);
    const unchanged = versionOf(layer);
    layer.opacity = 0.5;
    expect(versionOf(layer)).toBe(unchanged);
    expect(() => (layer.opacity = 2)).toThrow();
    layer.destroy();
  });

  it("reaches the materials of an object element from the first update", () => {
    const layer = new UIWorldLayer({ width: 100, height: 100 });
    const material = new MeshBasicMaterial({ transparent: true });
    const compileBefore = material.onBeforeCompile;
    new UIObjectElement(layer, new Mesh(new PlaneGeometry(1, 1), material));
    layer.update(0);
    expect(material.onBeforeCompile).not.toBe(compileBefore);
    const patchedCompile = material.onBeforeCompile;
    layer.opacity = 0.4;
    layer.update(0);
    const shader = compileShader(material);
    expect(shader.uniforms.laymurObjectOpacity.value).toBe(0.4);
    layer.opacity = 0.9;
    layer.update(0);
    expect(shader.uniforms.laymurObjectOpacity.value).toBe(0.9);
    expect(material.onBeforeCompile).toBe(patchedCompile);
    layer.destroy();
    expect(shader.uniforms.laymurObjectOpacity.value).toBe(1);
  });

  it("no longer fades a material taken out of an object element", () => {
    const layer = new UIWorldLayer({ width: 100, height: 100, opacity: 0.5 });
    const kept = new MeshBasicMaterial({ transparent: true });
    const removed = new MeshBasicMaterial({ transparent: true });
    const object = new Mesh(new PlaneGeometry(1, 1), kept);
    const child = new Mesh(new PlaneGeometry(1, 1), removed);
    object.add(child);
    new UIObjectElement(layer, object);
    layer.update(0);
    const shader = compileShader(removed);
    expect(shader.uniforms.laymurObjectOpacity.value).toBe(0.5);
    object.remove(child);
    layer.update(0);
    expect(shader.uniforms.laymurObjectOpacity.value).toBe(1);
    layer.destroy();
  });
});

describe("UITextureLayerMaterial", () => {
  it("passes its own opacity to the shader and follows the layer visibility", () => {
    const layer = new UITextureLayer({ width: 100, height: 100 });
    const material = new UITextureLayerMaterial(layer);
    material.opacity = 0.3;
    expect(material.uniforms.opacity.value).toBe(0.3);
    material.dispose();
    expect(material.visible).toBe(true);
    layer.mode = UIMode.HIDDEN;
    expect(material.visible).toBe(false);
    layer.mode = UIMode.VISIBLE;
    layer.destroy();
    expect(material.visible).toBe(false);
  });
});

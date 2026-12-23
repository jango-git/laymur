import type { InstancedBufferGeometry, Mesh, ShaderMaterial } from "three";
import { Texture } from "three";
import { describe, expect, it, vi } from "vitest";

import type { UILayer } from "../../src/core/index.js";
import { UIImage, UIMode, UIText, UITextureLayer } from "../../src/core/index.js";
import type { UISceneWrapper } from "../../src/core/wrappers/UISceneWrapper/UISceneWrapper.js";
import { createBox, createLayer } from "../helpers/elements.js";
import { contentObjects, versionOf } from "../helpers/layers.js";

function planeMeshes(layer: UILayer): Mesh<never, ShaderMaterial>[] {
  return contentObjects(layer).filter(
    (child): child is Mesh<never, ShaderMaterial> =>
      (child as Mesh).isMesh &&
      (child as Mesh<never, ShaderMaterial>).material.uniforms !== undefined,
  );
}

describe("plane meshes", () => {
  it("keep the mesh and material of an image alone in its mesh when it moves to another one", () => {
    const layer = new UITextureLayer({ width: 100, height: 100 });
    const image = new UIImage(layer, new Texture(), { width: 10, height: 10 });
    layer.update(0);
    const [mesh] = planeMeshes(layer);
    const disposed = vi.fn();
    mesh.material.addEventListener("dispose", disposed);

    const texture = new Texture();
    image.texture.set(texture);
    layer.update(0);
    expect(planeMeshes(layer)).toEqual([mesh]);
    expect(mesh.material.uniforms["p_texture"].value).toBe(texture);

    image.zIndex = 3;
    layer.update(0);
    expect(planeMeshes(layer)).toEqual([mesh]);
    expect(disposed).not.toHaveBeenCalled();
    layer.destroy();
  });

  it("dispose the material of a mesh left empty", () => {
    const layer = new UITextureLayer({ width: 100, height: 100 });
    const texture = new Texture();
    const below = new UIImage(layer, texture, { width: 10, height: 10, zIndex: 0 });
    const above = new UIImage(layer, new Texture(), { width: 10, height: 10, zIndex: 1 });
    layer.update(0);
    const meshes = planeMeshes(layer);
    expect(meshes).toHaveLength(2);
    const disposed = vi.fn();
    meshes[1].material.addEventListener("dispose", disposed);

    above.texture.set(texture);
    layer.update(0);
    expect(planeMeshes(layer)).toEqual([meshes[0]]);
    expect(disposed).toHaveBeenCalledOnce();
    below.destroy();
    above.destroy();
    layer.destroy();
  });
});

describe("a growing batch", () => {
  it("keeps its elements in one mesh and frees the buffers it outgrows", () => {
    const layer = new UITextureLayer({ width: 100, height: 100 });
    const texture = new Texture();
    const add = (zIndex: number): UIImage =>
      new UIImage(layer, texture, { width: 10, height: 10, zIndex });
    add(0);
    layer.update(0);
    const [mesh] = planeMeshes(layer);
    const geometry = mesh.geometry as InstancedBufferGeometry;
    const freed = vi.fn();
    geometry.addEventListener("dispose", freed);

    for (let zIndex = 1; zIndex < 20; zIndex++) {
      add(zIndex);
    }
    layer.update(0);
    expect(planeMeshes(layer)).toEqual([mesh]);
    expect(geometry.instanceCount).toBe(20);
    expect(freed).toHaveBeenCalled();
    layer.destroy();
  });
});

describe("drawing of hidden elements", () => {
  function createImages(
    layer: UILayer,
    textures: readonly Texture[],
    modes: readonly UIMode[],
  ): UIImage[] {
    return textures.map(
      (texture, zIndex) =>
        new UIImage(layer, texture, { width: 10, height: 10, zIndex, mode: modes[zIndex] }),
    );
  }

  function drawn(layer: UILayer): boolean[] {
    layer.update(0);
    return planeMeshes(layer)
      .sort((a, b) => a.renderOrder - b.renderOrder)
      .map((mesh) => mesh.visible);
  }

  const { HIDDEN, VISIBLE, INTERACTIVE } = UIMode;

  it("skips a hidden text and draws it once shown", () => {
    const layer = new UITextureLayer({ width: 100, height: 100 });
    const text = new UIText(layer, "text", { mode: HIDDEN });
    expect(drawn(layer)).toEqual([false]);
    text.mode = VISIBLE;
    expect(drawn(layer)).toEqual([true]);
    text.mode = INTERACTIVE;
    expect(drawn(layer)).toEqual([true]);
    text.mode = HIDDEN;
    expect(drawn(layer)).toEqual([false]);
    layer.destroy();
  });

  it("skips a batch only while all of its elements are hidden", () => {
    const layer = new UITextureLayer({ width: 100, height: 100 });
    const texture = new Texture();
    const [first, second] = createImages(layer, [texture, texture], [VISIBLE, VISIBLE]);
    expect(drawn(layer)).toEqual([true]);
    first.mode = HIDDEN;
    expect(drawn(layer)).toEqual([true]);
    second.mode = HIDDEN;
    expect(drawn(layer)).toEqual([false]);
    first.mode = VISIBLE;
    expect(drawn(layer)).toEqual([true]);
    layer.destroy();
  });

  it("skips a batch whose last visible element is destroyed", () => {
    const layer = new UITextureLayer({ width: 100, height: 100 });
    const texture = new Texture();
    const [first] = createImages(layer, [texture, texture], [VISIBLE, HIDDEN]);
    expect(drawn(layer)).toEqual([true]);
    first.destroy();
    expect(drawn(layer)).toEqual([false]);
    layer.destroy();
  });

  it("follows the elements when a batch is split and merged", () => {
    const layer = new UITextureLayer({ width: 100, height: 100 });
    const texture = new Texture();
    const other = new Texture();
    const images = createImages(layer, [texture, texture, texture], [VISIBLE, VISIBLE, HIDDEN]);
    expect(drawn(layer)).toEqual([true]);

    images[1].texture.set(other);
    expect(drawn(layer)).toEqual([true, true, false]);

    images[0].mode = HIDDEN;
    images[2].mode = VISIBLE;
    expect(drawn(layer)).toEqual([false, true, true]);

    images[1].texture.set(texture);
    expect(drawn(layer)).toEqual([true]);
    images[1].mode = HIDDEN;
    expect(drawn(layer)).toEqual([true]);
    images[2].mode = HIDDEN;
    expect(drawn(layer)).toEqual([false]);
    layer.destroy();
  });

  it("leaves uploads of the textures of hidden elements out of the content changes", () => {
    const layer = new UITextureLayer({ width: 100, height: 100 });
    const texture = new Texture();
    const [image] = createImages(layer, [texture], [HIDDEN]);
    layer.update(0);
    const wrapper = layer.sceneWrapper as UISceneWrapper;

    const hiddenTextureVersion = wrapper.textureVersion;
    texture.needsUpdate = true;
    expect(wrapper.textureVersion).toBe(hiddenTextureVersion);

    const version = versionOf(layer);
    image.mode = VISIBLE;
    layer.update(0);
    expect(versionOf(layer)).toBeGreaterThan(version);

    const shownTextureVersion = wrapper.textureVersion;
    texture.needsUpdate = true;
    expect(wrapper.textureVersion).toBeGreaterThan(shownTextureVersion);
    layer.destroy();
  });
});

describe("a change of the layout", () => {
  it("changes the scene only by the elements it moves", () => {
    const layer = createLayer();
    const box = createBox(layer);
    const image = new UIImage(layer, new Texture({ width: 8, height: 8 } as never));
    new UIImage(layer, new Texture({ width: 8, height: 8 } as never));
    layer.update(0);
    const version = versionOf(layer);
    box.x = 50;
    layer.update(0);
    expect(versionOf(layer)).toBe(version);
    image.x = 50;
    layer.update(0);
    expect(versionOf(layer)).toBe(version + 1);
    layer.destroy();
  });
});

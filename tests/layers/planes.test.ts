import type { Mesh, ShaderMaterial } from "three";
import { Texture } from "three";
import { describe, expect, it, vi } from "vitest";

import type { UILayer } from "../../src/core/index.js";
import { UIImage, UITextureLayer } from "../../src/core/index.js";
import { contentObjects } from "../helpers/layers.js";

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

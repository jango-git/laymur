import type { Line, Material, Mesh, Object3D, Points, Sprite } from "three";

type Renderable = Mesh | Line | Points | Sprite;

/** Whether three.js draws the object itself, as opposed to a container of other objects */
export function isRenderable(object: Object3D): object is Renderable {
  const candidate = object as Partial<Mesh & Line & Points & Sprite>;
  return (
    candidate.isMesh === true ||
    candidate.isLine === true ||
    candidate.isPoints === true ||
    candidate.isSprite === true
  );
}

/** Calls the callback for every material of the renderables under the object, itself included */
export function forEachMaterial(object: Object3D, callback: (material: Material) => void): void {
  object.traverse((child) => {
    if (!isRenderable(child)) {
      return;
    }
    const material = child.material;
    if (Array.isArray(material)) {
      for (const item of material) {
        callback(item);
      }
    } else {
      callback(material);
    }
  });
}

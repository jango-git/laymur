import type { Mesh as MeshType } from "three";
import { Mesh, MeshBasicMaterial, PlaneGeometry, Texture } from "three";
import { describe, expect, it } from "vitest";

import type { UILayer } from "../../src/core/index.js";
import { UIDummy, UIImage, UIMode, UIObjectElement, UITextureLayer } from "../../src/core/index.js";
import { contentObjects } from "../helpers/layers.js";

function topAt(layer: UILayer, elements: [string, UIDummy][], x: number, y: number) {
  let top: string | null = null;
  const handlers = elements.map(([name, element]) => {
    const handler = (): void => {
      top = name;
    };
    element.signalPointerPressed.on(handler);
    return [element, handler] as const;
  });
  layer.pressPointer(x, y, 1);
  layer.releasePointer(x, y, 1, false);
  for (const [element, handler] of handlers) {
    element.signalPointerPressed.off(handler);
  }
  return top;
}

describe("draw and input order", () => {
  it("follows zIndex, then creation", () => {
    const layer = new UITextureLayer({ width: 100, height: 100, mode: UIMode.INTERACTIVE });
    const options = { x: 0, y: 0, width: 100, height: 100, mode: UIMode.INTERACTIVE };
    const a = new UIDummy(layer, { ...options, zIndex: 1 });
    const b = new UIDummy(layer, options);
    const c = new UIDummy(layer, { ...options, zIndex: 1 });
    const elements: [string, UIDummy][] = [
      ["a", a],
      ["b", b],
      ["c", c],
    ];
    expect(topAt(layer, elements, 50, 50)).toBe("c");
    c.mode = UIMode.VISIBLE;
    expect(topAt(layer, elements, 50, 50)).toBe("a");
    b.zIndex = 5;
    expect(topAt(layer, elements, 50, 50)).toBe("b");
    layer.destroy();
  });

  it("draws an object element between the planes below and above it", () => {
    const layer = new UITextureLayer({ width: 100, height: 100 });
    const below = new UIImage(layer, new Texture(), { width: 10, height: 10, zIndex: 0 });
    const material = new MeshBasicMaterial({ transparent: true });
    const object = new Mesh(new PlaneGeometry(1, 1), material);
    const first = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ transparent: true }));
    object.add(first);
    new UIObjectElement(layer, object, { zIndex: 1 });
    const above = new UIImage(layer, new Texture(), { width: 10, height: 10, zIndex: 2 });
    layer.update(0);

    const orders = contentObjects(layer)
      .filter(
        (child): child is MeshType =>
          (child as MeshType).isMesh &&
          (child as MeshType<never, MeshBasicMaterial & { uniforms?: object }>).material
            .uniforms !== undefined,
      )
      .map((child) => child.renderOrder)
      .sort((x, y) => x - y);
    expect(orders).toHaveLength(2);
    expect(orders[0]).toBeLessThan(object.renderOrder);
    expect(object.renderOrder).toBeLessThan(first.renderOrder);
    expect(first.renderOrder).toBeLessThan(orders[1]);
    expect((object.parent as { isGroup?: boolean }).isGroup).toBeUndefined();
    below.destroy();
    above.destroy();
    layer.destroy();
  });
});

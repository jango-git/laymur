import type { UIDummyOptions, UILayer, UITextureLayerOptions } from "../../src/core/index.js";
import { UIDummy, UITextureLayer } from "../../src/core/index.js";

/** A texture layer, which needs no renderer to lay out */
export function createLayer(options: Partial<UITextureLayerOptions> = {}): UITextureLayer {
  return new UITextureLayer({ width: 400, height: 200, ...options });
}

/** A box element at the origin, 10 by 10 unless the options say otherwise */
export function createBox(layer: UILayer, options: Partial<UIDummyOptions> = {}): UIDummy {
  return new UIDummy(layer, { x: 0, y: 0, width: 10, height: 10, ...options });
}

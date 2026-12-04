import type { UILayerOptions } from "../UILayer/UILayer.Internal.js";

/** Configuration for texture layer */
export interface UITextureLayerOptions extends UILayerOptions {
  /**
   * Texture pixels per layer unit. Text and canvas-drawn elements rasterize at this density.
   * Lowered as needed to keep the texture within the largest size the GPU takes.
   */
  pixelsPerUnit: number;
  /** Multisample antialiasing samples of the texture, 0 for none. WebGL1 ignores it. */
  samples: number;
  /** Anisotropic filtering of the texture, 1 for none, for a layer seen at a slant */
  anisotropy: number;
}

export const TEXTURE_LAYER_DEFAULT_PIXELS_PER_UNIT = 1;
export const TEXTURE_LAYER_DEFAULT_SAMPLES = 0;
export const TEXTURE_LAYER_DEFAULT_ANISOTROPY = 1;

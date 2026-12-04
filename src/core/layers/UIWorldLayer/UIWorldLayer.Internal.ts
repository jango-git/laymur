import type { UILayerOptions } from "../UILayer/UILayer.Internal.js";

export interface UIWorldLayerOptions extends UILayerOptions {
  /** Width in scene units. The height follows the aspect of the layer. */
  worldWidth: number;
  /** Pixels per layer unit text and canvas-drawn elements rasterize at */
  pixelsPerUnit: number;
}

export const WORLD_LAYER_DEFAULT_WORLD_WIDTH = 1;
export const WORLD_LAYER_DEFAULT_PIXELS_PER_UNIT = 1;

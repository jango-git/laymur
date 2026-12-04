import type { HSLAdjustment } from "../../miscellaneous/generic-plane/shared.js";
import { UIBlendMode } from "../../miscellaneous/UIBlendMode.js";
import { UITransparencyMode } from "../../miscellaneous/UITransparencyMode.js";
import type { UIDrawnElementOptions } from "../UIDrawnElement/UIDrawnElement.Internal.js";

export interface UIElementOptions extends UIDrawnElementOptions {
  /** Alpha blending mode */
  transparencyMode: UITransparencyMode;
  /** Color blending mode (only affects BLEND transparency) */
  blendMode: UIBlendMode;
  /**
   * Hue shift in degrees. Applied to the linear color, so the hue of a color is not the one a
   * color picker shows for its sRGB value.
   */
  hue: number;
  /** Saturation multiplier (1 = unchanged, 0 = grayscale), applied to the linear color */
  saturation: number;
  /** Lightness offset (0 = unchanged), applied to the linear color */
  lightness: number;
}

export const ELEMENT_DEFAULT_TRANSPARENCY_MODE = UITransparencyMode.BLEND;

export const ELEMENT_DEFAULT_BLEND_MODE = UIBlendMode.NORMAL;

export const ELEMENT_DEFAULT_HUE = 0;
export const ELEMENT_DEFAULT_SATURATION = 1;
export const ELEMENT_DEFAULT_LIGHTNESS = 0;

/**
 * Packs the HSL adjustment into the shader attribute layout: hue in turns (degrees / 360), which
 * the shader wraps with fract(), saturation multiplier and lightness offset.
 */
export function packHSL(
  target: HSLAdjustment,
  hue: number,
  saturation: number,
  lightness: number,
): HSLAdjustment {
  target.h = hue / 360;
  target.s = saturation;
  target.l = lightness;
  return target;
}

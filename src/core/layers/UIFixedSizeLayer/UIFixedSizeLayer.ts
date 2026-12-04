import { assertValidPositiveNumber } from "../../miscellaneous/asserts.js";
import type { UILayerOptions, UILayerSetup } from "../UILayer/UILayer.Internal.js";
import { UILayer } from "../UILayer/UILayer.js";

/**
 * Layer shown in a scene, `UITextureLayer` or `UIWorldLayer`. Its size is given in layer units
 * and stays until {@link resize}, and its resolution is given in pixels per layer unit.
 */
export abstract class UIFixedSizeLayer extends UILayer {
  private pixelsPerUnitInternal: number;

  /**
   * @param pixelsPerUnit Pixels per layer unit asked for
   * @throws If pixelsPerUnit is not a positive number
   */
  constructor(options: Partial<UILayerOptions>, setup: UILayerSetup, pixelsPerUnit: number) {
    assertValidPositiveNumber(pixelsPerUnit, "UIFixedSizeLayer.constructor.pixelsPerUnit");
    super(options, setup);
    this.pixelsPerUnitInternal = pixelsPerUnit;
    this.setPixelDensity(pixelsPerUnit);
  }

  /**
   * Pixels per layer unit asked for, the resolution of the texture of a `UITextureLayer` and the
   * one text and canvas-drawn elements rasterize at. A change applies on the next render. See
   * `pixelDensity` for the one in use.
   */
  public get pixelsPerUnit(): number {
    return this.pixelsPerUnitInternal;
  }

  public set pixelsPerUnit(value: number) {
    assertValidPositiveNumber(value, "UIFixedSizeLayer.pixelsPerUnit");
    this.pixelsPerUnitInternal = value;
  }

  /**
   * Resizes the layer. The orientation follows the new size.
   */
  public resize(width: number, height: number): void {
    assertValidPositiveNumber(width, "UIFixedSizeLayer.resize.width");
    assertValidPositiveNumber(height, "UIFixedSizeLayer.resize.height");
    this.resizeInternal(width, height, this.calculateOrientation(width, height));
  }
}

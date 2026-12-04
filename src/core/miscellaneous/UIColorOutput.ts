/** Color a layer writes */
export enum UIColorOutput {
  /**
   * Color in the output color space three.js picks for the target: the color space of the
   * renderer on the canvas, linear in a render target
   */
  RENDERER = 0,
  /**
   * sRGB-encoded color blended in sRGB, as on an sRGB canvas, whatever the target. For a render
   * target whose content is shown without conversion, as the texture of `UITextureLayer` is.
   */
  SRGB = 1,
}

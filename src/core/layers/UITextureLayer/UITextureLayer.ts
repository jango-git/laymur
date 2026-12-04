import type { Texture, WebGLRenderer } from "three";
import { Vector2 } from "three";

import {
  assertValidNonNegativeInteger,
  assertValidPositiveNumber,
} from "../../miscellaneous/asserts.js";
import type { Vector2Like } from "../../miscellaneous/math.js";
import { UIFixedSizeLayer } from "../UIFixedSizeLayer/UIFixedSizeLayer.js";
import { UIRenderTargetOutput } from "../UILayerOutput/UIRenderTargetOutput.js";
import type { UITextureLayerOptions } from "./UITextureLayer.Internal.js";
import {
  TEXTURE_LAYER_DEFAULT_ANISOTROPY,
  TEXTURE_LAYER_DEFAULT_PIXELS_PER_UNIT,
  TEXTURE_LAYER_DEFAULT_SAMPLES,
} from "./UITextureLayer.Internal.js";

/**
 * Layer drawn into a texture, to be shown on `UILayerPlane` or on any mesh with
 * `UITextureLayerMaterial`. The texture is drawn again only when the content of the layer changes,
 * see `invalidate`. Call {@link render} every frame before the scene showing the texture is drawn. To draw the elements
 * straight into the scene instead, see `UIWorldLayer`.
 *
 * The layer takes no input by itself. On a `UILayerPlane`, `UIScenePointerInput` passes it the
 * pointer events of the page. Otherwise raycast the scene and pass the hits on with
 * {@link pressPointer} and the other pointer methods, in layer coordinates, see
 * {@link projectUV}.
 */
export class UITextureLayer extends UIFixedSizeLayer {
  private readonly targetOutput: UIRenderTargetOutput;

  constructor(options?: Partial<UITextureLayerOptions>) {
    const samples = options?.samples ?? TEXTURE_LAYER_DEFAULT_SAMPLES;
    assertValidNonNegativeInteger(samples, "UITextureLayer.constructor.options.samples");
    const anisotropy = options?.anisotropy ?? TEXTURE_LAYER_DEFAULT_ANISOTROPY;
    assertValidPositiveNumber(anisotropy, "UITextureLayer.constructor.options.anisotropy");

    const output = new UIRenderTargetOutput(samples, anisotropy);
    super(
      options ?? {},
      { output },
      options?.pixelsPerUnit ?? TEXTURE_LAYER_DEFAULT_PIXELS_PER_UNIT,
    );
    this.targetOutput = output;
    this.signalContextRestored.on(this.handleContextRestored);
  }

  /**
   * Texture the layer is drawn into, the same object for the life of the layer. It holds the
   * color the layer would leave on the canvas, sRGB-encoded and premultiplied by alpha, with no
   * color space set. `UITextureLayerMaterial` shows it as such.
   */
  public get texture(): Texture {
    return this.targetOutput.texture;
  }

  /**
   * Multisample antialiasing samples of the texture, 0 for none. WebGL1 ignores it. A change
   * reallocates the texture on the next render.
   */
  public get samples(): number {
    return this.targetOutput.samples;
  }

  /** Anisotropic filtering of the texture, 1 for none. A change reallocates the texture on the next render. */
  public get anisotropy(): number {
    return this.targetOutput.anisotropy;
  }

  public set samples(value: number) {
    assertValidNonNegativeInteger(value, "UITextureLayer.samples");
    this.targetOutput.samples = value;
  }

  public set anisotropy(value: number) {
    assertValidPositiveNumber(value, "UITextureLayer.anisotropy");
    this.targetOutput.anisotropy = value;
  }

  /**
   * Converts a texture coordinate, such as the uv of a raycast hit on a mesh showing the layer,
   * to layer coordinates
   * @param uv Texture coordinate, (0, 0) at the bottom left corner of the layer
   * @param result Vector to write into
   */
  public projectUV(uv: Vector2Like, result = new Vector2()): Vector2 {
    return result.set(uv.x * this.width, uv.y * this.height);
  }

  /** Destroys the layer with its elements and constraints, and frees the texture */
  public override destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.signalContextRestored.off(this.handleContextRestored);
    super.destroy();
  }

  /** Sizes the texture for the layer and the pixels per unit asked for */
  protected override prepareOutput(renderer: WebGLRenderer): void {
    this.setPixelDensity(
      this.targetOutput.configure(renderer, this.width, this.height, this.pixelsPerUnit),
    );
  }

  private readonly handleContextRestored = (): void => {
    this.invalidate();
  };
}

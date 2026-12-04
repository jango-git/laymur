import type { Texture, WebGLRenderer } from "three";
import {
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  RGBAFormat,
  UnsignedByteType,
  Vector2,
  WebGLRenderTarget,
} from "three";

import {
  assertValidNonNegativeInteger,
  assertValidNumber,
  assertValidPositiveNumber,
} from "../../miscellaneous/asserts.js";
import type { Vector2Like } from "../../miscellaneous/math.js";
import { UIColorOutput } from "../../miscellaneous/UIColorOutput.js";
import { isUIModeInteractive } from "../../miscellaneous/UIMode.js";
import { withRenderTarget } from "../../miscellaneous/withRenderTarget.js";
import { UILayer } from "../UILayer/UILayer.js";
import type { UITextureLayerOptions } from "./UITextureLayer.Internal.js";
import {
  TEXTURE_LAYER_DEFAULT_ANISOTROPY,
  TEXTURE_LAYER_DEFAULT_PIXELS_PER_UNIT,
  TEXTURE_LAYER_DEFAULT_SAMPLES,
} from "./UITextureLayer.Internal.js";

/**
 * Layer drawn into a texture, to be shown in the scene, on `UILayerPlane` or on any mesh with
 * `UITextureLayerMaterial`. The size is given in layer units and stays until `resize`. The
 * texture is drawn again only when the content of the layer changes, see `invalidate`.
 *
 * The layer takes no input by itself: raycast the scene and pass the hits on with
 * {@link pressPointer} and the other pointer methods, in layer coordinates, see
 * {@link projectUV}.
 */
export class UITextureLayer extends UILayer {
  private readonly renderTarget: WebGLRenderTarget;
  private pixelsPerUnitInternal: number;
  /** Scene revision and texture version the texture was last drawn with */
  private drawnRevision = -1;
  private drawnTextureVersion = -1;

  constructor(options?: Partial<UITextureLayerOptions>) {
    super(options ?? {}, { colorOutput: UIColorOutput.SRGB });

    const pixelsPerUnit = options?.pixelsPerUnit ?? TEXTURE_LAYER_DEFAULT_PIXELS_PER_UNIT;
    assertValidPositiveNumber(pixelsPerUnit, "UITextureLayer.constructor.options.pixelsPerUnit");
    const samples = options?.samples ?? TEXTURE_LAYER_DEFAULT_SAMPLES;
    assertValidNonNegativeInteger(samples, "UITextureLayer.constructor.options.samples");
    const anisotropy = options?.anisotropy ?? TEXTURE_LAYER_DEFAULT_ANISOTROPY;
    assertValidPositiveNumber(anisotropy, "UITextureLayer.constructor.options.anisotropy");

    this.pixelsPerUnitInternal = pixelsPerUnit;
    this.setPixelDensity(pixelsPerUnit);
    this.renderTarget = new WebGLRenderTarget(
      Math.max(Math.round(this.width * pixelsPerUnit), 1),
      Math.max(Math.round(this.height * pixelsPerUnit), 1),
      {
        format: RGBAFormat,
        type: UnsignedByteType,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        generateMipmaps: false,
        depthBuffer: true,
        stencilBuffer: false,
        samples,
        anisotropy,
      },
    );

    this.signalContextRestored.on(this.handleContextRestored);
  }

  /**
   * Texture the layer is drawn into, the same object for the life of the layer. It holds the
   * color the layer would leave on the canvas: sRGB-encoded and premultiplied by alpha, with no
   * color space set. `UITextureLayerMaterial` shows it as such.
   */
  public get texture(): Texture {
    return this.renderTarget.texture;
  }

  /** Texture pixels per layer unit asked for, see `pixelDensity` for the one in use */
  public get pixelsPerUnit(): number {
    return this.pixelsPerUnitInternal;
  }

  /** Multisample antialiasing samples of the texture, 0 for none. WebGL1 ignores it. */
  public get samples(): number {
    return this.renderTarget.samples;
  }

  /** Anisotropic filtering of the texture, 1 for none */
  public get anisotropy(): number {
    return this.renderTarget.texture.anisotropy;
  }

  /** Updates the texture pixels per layer unit; the texture is resized on the next render */
  public set pixelsPerUnit(value: number) {
    assertValidPositiveNumber(value, "UITextureLayer.pixelsPerUnit");
    this.pixelsPerUnitInternal = value;
  }

  /** Updates the samples. A change reallocates the texture on the next render. */
  public set samples(value: number) {
    assertValidNonNegativeInteger(value, "UITextureLayer.samples");
    if (this.renderTarget.samples !== value) {
      this.renderTarget.samples = value;
      this.renderTarget.dispose();
      this.invalidate();
    }
  }

  /** Updates the anisotropic filtering. A change reallocates the texture on the next render. */
  public set anisotropy(value: number) {
    assertValidPositiveNumber(value, "UITextureLayer.anisotropy");
    const texture = this.renderTarget.texture;
    if (texture.anisotropy !== value) {
      texture.anisotropy = value;
      this.renderTarget.dispose();
      this.invalidate();
    }
  }

  /**
   * Resizes the layer. The orientation follows the new size.
   * @param width New width in layer units
   * @param height New height in layer units
   */
  public resize(width: number, height: number): void {
    assertValidPositiveNumber(width, "UITextureLayer.resize.width");
    assertValidPositiveNumber(height, "UITextureLayer.resize.height");
    this.resizeInternal(width, height, this.calculateOrientation(width, height));
  }

  /**
   * Converts a texture coordinate, such as the uv of a raycast hit on a mesh showing the layer,
   * to layer coordinates
   * @param uv Texture coordinate, (0, 0) at the bottom left corner of the layer
   * @param result Reusable vector instance
   * @returns Layer coordinates
   */
  public projectUV(uv: Vector2Like, result = new Vector2()): Vector2 {
    return result.set(uv.x * this.width, uv.y * this.height);
  }

  /**
   * Passes a press on to the elements
   * @param x Horizontal position in layer coordinates
   * @param y Vertical position in layer coordinates
   * @param identifier Pointer identifier, such as `PointerEvent.pointerId`
   */
  public pressPointer(x: number, y: number, identifier: number): void {
    if (this.acceptsInput()) {
      this.abandonedPointers.acceptPress(identifier);
      this.inputWrapperInternal.onPointerDown(x, y, identifier);
    }
  }

  /**
   * Passes a move on to the elements, pressed or hovering
   * @param x Horizontal position in layer coordinates
   * @param y Vertical position in layer coordinates
   * @param identifier Pointer identifier
   * @param pressed Whether a button is held, such as `PointerEvent.buttons !== 0`
   */
  public movePointer(x: number, y: number, identifier: number, pressed: boolean): void {
    if (this.acceptsInput() && this.abandonedPointers.acceptMove(identifier, pressed)) {
      this.inputWrapperInternal.onPointerMove(x, y, identifier);
    }
  }

  /**
   * Passes a release on to the elements
   * @param x Horizontal position in layer coordinates
   * @param y Vertical position in layer coordinates
   * @param identifier Pointer identifier
   * @param hovering Whether the pointer stays over the layer after the release, as a mouse does
   */
  public releasePointer(x: number, y: number, identifier: number, hovering: boolean): void {
    if (this.acceptsInput() && this.abandonedPointers.acceptEnd(identifier)) {
      this.inputWrapperInternal.onPointerUp(x, y, identifier, hovering);
    }
  }

  /**
   * Cancels a pointer, pressed or hovering: no release follows. Call it also when a hovering
   * pointer leaves the layer, so that the element under it stops being hovered.
   * @param identifier Pointer identifier
   */
  public cancelPointer(identifier: number): void {
    if (this.acceptsInput() && this.abandonedPointers.acceptEnd(identifier)) {
      this.inputWrapperInternal.onPointerCancel(identifier);
    }
  }

  /**
   * Draws the layer into its texture if its content changed. Call it every frame before the
   * scene showing the texture is drawn.
   * @param renderer Three.js WebGL renderer
   * @param deltaTime Time since last frame in seconds
   */
  public render(renderer: WebGLRenderer, deltaTime: number): void {
    assertValidNumber(deltaTime, "UITextureLayer.render.deltaTime");
    if (this.destroyed) {
      return;
    }
    this.configureTarget(renderer);
    super.renderInternal(renderer, deltaTime);
  }

  /** Destroys the layer with its elements and constraints, and frees the texture */
  public override destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.signalContextRestored.off(this.handleContextRestored);
    super.destroy();
    this.renderTarget.dispose();
  }

  /**
   * Draws the scene into the texture if it changed since the last draw. The texture versions are
   * taken before the draw, so that a texture uploaded during the draw, as a video is, brings the
   * next one.
   */
  protected override drawLayerScene(renderer: WebGLRenderer): void {
    this.flushScene();
    const revision = this.sceneRevision;
    const textureVersion = this.sceneTextureVersion;
    if (revision === this.drawnRevision && textureVersion === this.drawnTextureVersion) {
      return;
    }
    this.drawnRevision = revision;
    this.drawnTextureVersion = textureVersion;
    withRenderTarget(renderer, this.renderTarget, () => {
      this.renderScene(renderer, true);
    });
  }

  protected override compileLayerScene(renderer: WebGLRenderer): Promise<void> {
    this.configureTarget(renderer);
    return withRenderTarget(renderer, this.renderTarget, () => super.compileLayerScene(renderer));
  }

  /** The layer takes input only through its pointer methods, so it has no one to tell */
  protected override reportPointerCancelledByLayer(): void {
    return;
  }

  private acceptsInput(): boolean {
    return !this.destroyed && isUIModeInteractive(this.mode);
  }

  /**
   * Sizes the texture for the layer size and pixels per unit, within the largest texture the GPU
   * takes. Mipmaps are built on WebGL2, and on WebGL1 for power-of-two sizes only. Three.js
   * r163 and later have no isWebGL2 flag, being WebGL2 only. A change of the filters
   * reallocates the target, since they are applied when it is allocated.
   */
  private configureTarget(renderer: WebGLRenderer): void {
    const maxSize = renderer.capabilities.maxTextureSize;
    const density = Math.min(
      this.pixelsPerUnitInternal,
      maxSize / this.width,
      maxSize / this.height,
    );
    if (density !== this.pixelDensity) {
      this.setPixelDensity(density);
    }

    const width = MathUtils.clamp(Math.round(this.width * density), 1, maxSize);
    const height = MathUtils.clamp(Math.round(this.height * density), 1, maxSize);
    const isWebGL2 = (renderer.capabilities as { isWebGL2?: boolean }).isWebGL2 !== false;
    const mipmaps = isWebGL2 || (MathUtils.isPowerOfTwo(width) && MathUtils.isPowerOfTwo(height));

    const texture = this.renderTarget.texture;
    if (texture.generateMipmaps !== mipmaps) {
      texture.generateMipmaps = mipmaps;
      texture.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
      this.renderTarget.dispose();
      this.invalidate();
    }

    if (this.renderTarget.width !== width || this.renderTarget.height !== height) {
      this.renderTarget.setSize(width, height);
      this.invalidate();
    }
  }

  private readonly handleContextRestored = (): void => {
    this.invalidate();
  };
}

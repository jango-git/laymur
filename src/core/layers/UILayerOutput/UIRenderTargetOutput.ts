import type { Material, Texture, WebGLRenderer } from "three";
import {
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  RGBAFormat,
  UnsignedByteType,
  WebGLRenderTarget,
} from "three";

import { UIColorOutput } from "../../miscellaneous/UIColorOutput.js";
import { withRenderTarget } from "../../miscellaneous/withRenderTarget.js";
import { UICameraOutput } from "./UICameraOutput.js";

/**
 * Draws the content of the layer into a texture of its own, sRGB-encoded and premultiplied, and
 * only when the content changed since the last draw
 * @internal
 */
export class UIRenderTargetOutput extends UICameraOutput {
  private readonly renderTarget: WebGLRenderTarget;
  /** Scene version and texture version the texture was last drawn with */
  private drawnVersion = -1;
  private drawnTextureVersion = -1;

  constructor(samples: number, anisotropy: number) {
    super(UIColorOutput.SRGB);
    this.renderTarget = new WebGLRenderTarget(1, 1, {
      format: RGBAFormat,
      type: UnsignedByteType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: false,
      depthBuffer: true,
      stencilBuffer: false,
      samples,
      anisotropy,
    });
  }

  public override get ownsRenderTarget(): boolean {
    return true;
  }

  public get texture(): Texture {
    return this.renderTarget.texture;
  }

  public get samples(): number {
    return this.renderTarget.samples;
  }

  public get anisotropy(): number {
    return this.renderTarget.texture.anisotropy;
  }

  /** A change reallocates the texture on the next draw */
  public set samples(value: number) {
    if (this.renderTarget.samples !== value) {
      this.renderTarget.samples = value;
      this.renderTarget.dispose();
      this.content.invalidate();
    }
  }

  /** A change reallocates the texture on the next draw */
  public set anisotropy(value: number) {
    const texture = this.renderTarget.texture;
    if (texture.anisotropy !== value) {
      texture.anisotropy = value;
      this.renderTarget.dispose();
      this.content.invalidate();
    }
  }

  /**
   * Sizes the texture for the layer size and pixels per unit, within the largest texture the GPU
   * takes. Mipmaps are built on WebGL2, and on WebGL1 for power-of-two sizes only. Three.js
   * r163 and later have no isWebGL2 flag, being WebGL2 only. A change of the filters
   * reallocates the target, since they are applied when it is allocated.
   * @param pixelsPerUnit Texture pixels per layer unit asked for
   * @returns Texture pixels per layer unit in use
   */
  public configure(
    renderer: WebGLRenderer,
    width: number,
    height: number,
    pixelsPerUnit: number,
  ): number {
    const maxSize = renderer.capabilities.maxTextureSize;
    const density = Math.min(pixelsPerUnit, maxSize / width, maxSize / height);

    const targetWidth = MathUtils.clamp(Math.round(width * density), 1, maxSize);
    const targetHeight = MathUtils.clamp(Math.round(height * density), 1, maxSize);
    const isWebGL2 = (renderer.capabilities as { isWebGL2?: boolean }).isWebGL2 !== false;
    const mipmaps =
      isWebGL2 || (MathUtils.isPowerOfTwo(targetWidth) && MathUtils.isPowerOfTwo(targetHeight));

    const texture = this.renderTarget.texture;
    if (texture.generateMipmaps !== mipmaps) {
      texture.generateMipmaps = mipmaps;
      texture.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
      this.renderTarget.dispose();
      this.content.invalidate();
    }

    if (this.renderTarget.width !== targetWidth || this.renderTarget.height !== targetHeight) {
      this.renderTarget.setSize(targetWidth, targetHeight);
      this.content.invalidate();
    }
    return density;
  }

  /**
   * Draws the content into the texture if it changed since the last draw. The texture versions
   * are taken before the draw, so that a texture uploaded during the draw, as a video is, brings
   * the next one.
   */
  public override draw(renderer: WebGLRenderer): void {
    const content = this.content;
    content.flush();
    const version = content.version;
    const textureVersion = content.textureVersion;
    if (version === this.drawnVersion && textureVersion === this.drawnTextureVersion) {
      return;
    }
    this.drawnVersion = version;
    this.drawnTextureVersion = textureVersion;
    withRenderTarget(renderer, this.renderTarget, () => {
      this.renderScene(renderer, true);
    });
  }

  public override resize(width: number, height: number): void {
    super.resize(width, height);
    this.content.invalidate();
  }

  public override compile(renderer: WebGLRenderer): Material[] {
    return withRenderTarget(renderer, this.renderTarget, () => super.compile(renderer));
  }

  public override destroy(): void {
    super.destroy();
    this.renderTarget.dispose();
  }
}

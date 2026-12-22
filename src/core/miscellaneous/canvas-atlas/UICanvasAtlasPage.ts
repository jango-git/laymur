import type { Texture, WebGLRenderer } from "three";
import {
  LinearFilter,
  NoColorSpace,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
  WebGLRenderTarget,
} from "three";

import { checkSRGBSupport } from "../webglCapabilities.js";
import { withRenderTarget } from "../withRenderTarget.js";
import type { UIPackedRect } from "./UIShelfPacker.js";
import { UIShelfPacker } from "./UIShelfPacker.js";

/**
 * Pixels around the content of a place of a shared page. They repeat its outer pixels, so linear
 * filtering at the border reads the same colors as in a texture of its own.
 */
export const SHARED_PAGE_EDGE = 1;

/**
 * One texture of an atlas, shared by many places or filled by a single large one. It is the
 * texture of a render target, which three.js allocates without a copy in main memory.
 * @internal
 */
export class UICanvasAtlasPage {
  /** Pixels around the content of each place */
  public readonly edge: number;
  private readonly renderTarget: WebGLRenderTarget;
  private readonly packer: UIShelfPacker;
  private allocated = false;

  /** @param shared Whether the page holds many places */
  constructor(
    public readonly width: number,
    public readonly height: number,
    public readonly shared: boolean,
  ) {
    this.edge = shared ? SHARED_PAGE_EDGE : 0;
    this.packer = new UIShelfPacker(width, height);
    this.renderTarget = new WebGLRenderTarget(width, height, {
      format: RGBAFormat,
      type: UnsignedByteType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: false,
      depthBuffer: false,
      stencilBuffer: false,
    });
    this.renderTarget.texture.colorSpace = checkSRGBSupport() ? SRGBColorSpace : NoColorSpace;
    this.renderTarget.texture.flipY = true;
  }

  public get texture(): Texture {
    return this.renderTarget.texture;
  }

  public get empty(): boolean {
    return this.packer.empty;
  }

  /**
   * Takes room for content
   * @param width Width of the content in pixels
   * @param height Height of the content in pixels
   * @returns Rectangle with the edge around the content, null if there is no room
   */
  public insert(width: number, height: number): UIPackedRect | null {
    return this.packer.insert(width + this.edge * 2, height + this.edge * 2);
  }

  /**
   * Takes room for several drawings at once
   * @returns Rectangles in the order of the drawings, null and nothing taken if they do not all fit
   */
  public insertAll(
    drawings: readonly { readonly pixelWidth: number; readonly pixelHeight: number }[],
  ): UIPackedRect[] | null {
    const rooms: UIPackedRect[] = [];
    for (const { pixelWidth, pixelHeight } of drawings) {
      const room = this.insert(pixelWidth, pixelHeight);
      if (room === null) {
        for (const taken of rooms) {
          this.remove(taken);
        }
        return null;
      }
      rooms.push(room);
    }
    return rooms;
  }

  public remove(room: UIPackedRect): void {
    this.packer.remove(room);
  }

  /** Creates the texture on the GPU before the first upload, and again after a lost context */
  public allocate(renderer: WebGLRenderer): void {
    if (!this.allocated) {
      this.allocated = true;
      withRenderTarget(renderer, this.renderTarget, () => undefined);
    }
  }

  /** Notes that the context was lost with the texture */
  public forget(): void {
    this.allocated = false;
  }

  public destroy(): void {
    this.renderTarget.dispose();
  }
}

import type { CanvasTexture, Matrix3 } from "three";

import type { UICanvas, UICanvasRenderingContext2D } from "../canvas.js";
import { createCanvas, createCanvasTexture, getCanvas2DContext } from "../canvas.js";
import { UIAffineMatrix3 } from "../UIAffineMatrix3.js";
import { calculateRasterSide, RASTER_MIN_SIDE } from "./rasterSize.js";
import type { UICanvasContent, UICanvasPlace } from "./UICanvasPlace.js";

/**
 * Canvas drawn into a texture of its own. A texture of another size is created anew, since
 * three.js cannot resize an uploaded texture.
 * @internal
 */
export class UICanvasSurface implements UICanvasPlace {
  public readonly canvas: UICanvas;
  public readonly textureTransform: Matrix3 = new UIAffineMatrix3();
  private readonly context: UICanvasRenderingContext2D;
  private textureInternal: CanvasTexture;

  /**
   * @param subject Name of the owner, used in errors
   * @param frequentRedraw Whether the canvas is kept in main memory, see `getCanvas2DContext`
   * @throws If the browser gives no 2D context
   */
  constructor(subject: string, frequentRedraw: boolean) {
    this.canvas = createCanvas(RASTER_MIN_SIDE, RASTER_MIN_SIDE);
    this.context = getCanvas2DContext(this.canvas, frequentRedraw, subject);
    this.textureInternal = createCanvasTexture(this.canvas);
    this.textureInternal.needsUpdate = true;
  }

  public get texture(): CanvasTexture {
    return this.textureInternal;
  }

  /**
   * Draws the content at once. The canvas sides are whole pixels, so the content is stretched
   * exactly onto them.
   */
  public redraw(content: UICanvasContent, width: number, height: number, scale: number): void {
    const canvasWidth = calculateRasterSide(width, scale);
    const canvasHeight = calculateRasterSide(height, scale);
    const resized = this.canvas.width !== canvasWidth || this.canvas.height !== canvasHeight;

    if (resized) {
      this.canvas.width = canvasWidth;
      this.canvas.height = canvasHeight;
      this.textureInternal.dispose();
      this.textureInternal = createCanvasTexture(this.canvas);
    }

    this.context.setTransform(1, 0, 0, 1, 0, 0);
    this.context.clearRect(0, 0, canvasWidth, canvasHeight);
    this.context.setTransform(canvasWidth / width, 0, 0, canvasHeight / height, 0, 0);
    content.draw(this.context);
    this.textureInternal.needsUpdate = true;

    if (resized) {
      content.onPlaceChanged();
    }
  }

  /** Frees the texture */
  public destroy(): void {
    this.textureInternal.dispose();
  }
}

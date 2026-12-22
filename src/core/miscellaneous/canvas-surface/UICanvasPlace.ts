import type { Matrix3, Texture } from "three";

import type { UICanvasRenderingContext2D } from "../canvas.js";

/** What a place draws, and who hears that the place moved */
export interface UICanvasContent {
  /** Draws the content on a cleared canvas whose transform maps content units onto it */
  draw(context: UICanvasRenderingContext2D): void;
  /** The texture or the texture transform of the place changed */
  onPlaceChanged(): void;
}

/**
 * Where the drawn content of a canvas element is kept: a texture of its own or a part of a shared
 * one
 * @internal
 */
export interface UICanvasPlace {
  /** Texture holding the content */
  readonly texture: Texture;
  /** Transform from the unit square of the element to the UV of the content in the texture */
  readonly textureTransform: Matrix3;

  /**
   * Draws the content again before the next frame is drawn
   * @param width Content width in content units
   * @param height Content height in content units
   * @param scale Raster pixels per content unit
   */
  redraw(content: UICanvasContent, width: number, height: number, scale: number): void;

  /** Gives the place up */
  destroy(): void;
}

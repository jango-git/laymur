import type { CanvasTexture, Texture, WebGLRenderer } from "three";
import { REVISION, Vector2 } from "three";

import type { UICanvasRenderingContext2D } from "../canvas.js";
import { createCanvas, createCanvasTexture, getCanvas2DContext } from "../canvas.js";
import type { UICanvasAtlasPage } from "./UICanvasAtlasPage.js";
import type { UICanvasDrawing } from "./UICanvasAtlasPlace.js";
import type { UIPackedRect } from "./UIShelfPacker.js";

/** `copyTextureToTexture` of three r165 and later. The typings laymur is built with are older. */
type CopyTextureFromSource = (
  source: Texture,
  destination: Texture,
  sourceRegion: null,
  position: Vector2,
) => void;

const TEMP_POSITION = new Vector2();

/**
 * Uploads a canvas into a part of a texture
 * @param source Texture of the canvas, which itself is never drawn with
 * @param x Left edge of the part in pixels
 * @param y Bottom edge of the part in pixels, up from the bottom of the texture
 */
function uploadCanvas(
  renderer: WebGLRenderer,
  source: CanvasTexture,
  destination: Texture,
  x: number,
  y: number,
): void {
  const position = TEMP_POSITION.set(x, y);
  if (Number.parseInt(REVISION, 10) >= 165) {
    const copy = renderer.copyTextureToTexture as unknown as CopyTextureFromSource;
    copy.call(renderer, source, destination, null, position);
  } else {
    renderer.copyTextureToTexture(position, source, destination);
  }
}

/** Fills the outermost pixels of the canvas with copies of the pixels next to them */
function repeatOuterPixels(context: UICanvasRenderingContext2D): void {
  const { canvas } = context;
  const { width, height } = canvas;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, width, 1);
  context.clearRect(0, height - 1, width, 1);
  context.clearRect(0, 0, 1, height);
  context.clearRect(width - 1, 0, 1, height);
  context.drawImage(canvas, 0, 1, width, 1, 0, 0, width, 1);
  context.drawImage(canvas, 0, height - 2, width, 1, 0, height - 1, width, 1);
  context.drawImage(canvas, 1, 0, 1, height, 0, 0, 1, height);
  context.drawImage(canvas, width - 2, 0, 1, height, width - 1, 0, 1, height);
}

/**
 * Draws content into the rooms of atlas pages through one canvas, used for each in turn
 * @internal
 */
export class UICanvasAtlasBrush {
  private readonly context: UICanvasRenderingContext2D;
  private readonly texture: CanvasTexture;

  /**
   * @param frequentRedraw Whether the canvas is kept in main memory, see `getCanvas2DContext`
   * @throws If the browser gives no 2D context
   */
  constructor(private readonly frequentRedraw: boolean) {
    const canvas = createCanvas(1, 1);
    this.context = getCanvas2DContext(canvas, frequentRedraw, "UICanvasAtlas");
    this.texture = createCanvasTexture(canvas);
  }

  public draw(
    renderer: WebGLRenderer,
    page: UICanvasAtlasPage,
    room: UIPackedRect,
    { content, width, height, pixelWidth, pixelHeight }: UICanvasDrawing,
  ): void {
    const { context } = this;
    const { canvas } = context;
    const { edge } = page;

    /* Setting a side clears the canvas and resets the state the previous content left */
    canvas.width = pixelWidth + edge * 2;
    canvas.height = pixelHeight + edge * 2;
    context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, edge, edge);
    content.draw(context);
    if (edge > 0) {
      repeatOuterPixels(context);
    }

    page.allocate(renderer);
    uploadCanvas(
      renderer,
      this.texture,
      page.texture,
      room.x,
      page.height - room.y - canvas.height,
    );
  }

  /**
   * Ends a row of draws. A canvas keeps its memory while it is large, so it is shrunk, unless
   * the next frame draws again.
   */
  public rest(): void {
    if (!this.frequentRedraw) {
      this.context.canvas.width = 1;
      this.context.canvas.height = 1;
    }
  }
}

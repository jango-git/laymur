import type { Texture } from "three";
import { Matrix3 } from "three";

import type { UILayer } from "../../layers/UILayer/UILayer.js";
import { calculateRasterSide } from "../canvas-surface/rasterSize.js";
import type { UICanvasContent, UICanvasPlace } from "../canvas-surface/UICanvasPlace.js";
import { TEXTURE_DEFAULT_TEXTURE } from "../texture/UITextureView.Internal.js";
import { UIAffineMatrix3 } from "../UIAffineMatrix3.js";
import type { UICanvasAtlasPage } from "./UICanvasAtlasPage.js";
import type { UIPackedRect } from "./UIShelfPacker.js";

/** Smallest part of its room a side of the content takes before the content moves to a smaller one */
const ROOM_MIN_FILL = 0.5;

const TEMP_TRANSFORM = new Matrix3();

/** Content to draw and its size */
export interface UICanvasDrawing {
  readonly content: UICanvasContent;
  /** Size in content units */
  readonly width: number;
  readonly height: number;
  /** Size in pixels of the page */
  readonly pixelWidth: number;
  readonly pixelHeight: number;
}

/** Who finds room for the places, see UICanvasAtlasPages */
export interface UICanvasAtlasPlaceOwner {
  /** Takes the place in on the first call and has its drawing drawn */
  request(place: UICanvasAtlasPlace): void;
  remove(place: UICanvasAtlasPlace): void;
}

/**
 * Part of an atlas page holding the content of one element. It has no room until the layer of the
 * element is brought up to date.
 * @internal
 */
export class UICanvasAtlasPlace implements UICanvasPlace {
  public readonly textureTransform = new UIAffineMatrix3();
  private drawingInternal: UICanvasDrawing | null = null;
  private pageInternal: UICanvasAtlasPage | null = null;
  private roomInternal: UIPackedRect | null = null;
  /** Page the element was last pointed at */
  private appliedPage: UICanvasAtlasPage | null = null;

  constructor(
    private readonly owner: UICanvasAtlasPlaceOwner,
    public readonly layer: UILayer,
  ) {}

  public get texture(): Texture {
    return this.pageInternal?.texture ?? TEXTURE_DEFAULT_TEXTURE;
  }

  /** What the place shows, null before the first redraw */
  public get drawing(): UICanvasDrawing | null {
    return this.drawingInternal;
  }

  public get page(): UICanvasAtlasPage | null {
    return this.pageInternal;
  }

  /** Rectangle of the page taken by the place, the edge around the content included */
  public get room(): UIPackedRect | null {
    return this.roomInternal;
  }

  /** Whether the drawing fits the room and does not waste it */
  public get fitsRoom(): boolean {
    const page = this.pageInternal;
    const room = this.roomInternal;
    const drawing = this.drawingInternal;
    if (page === null || room === null || drawing === null) {
      return false;
    }
    const width = drawing.pixelWidth + page.edge * 2;
    const height = drawing.pixelHeight + page.edge * 2;
    if (!page.shared) {
      return width === room.width && height === room.height;
    }
    return (
      width <= room.width &&
      height <= room.height &&
      width >= room.width * ROOM_MIN_FILL &&
      height >= room.height * ROOM_MIN_FILL
    );
  }

  public redraw(content: UICanvasContent, width: number, height: number, scale: number): void {
    this.drawingInternal = {
      content,
      width,
      height,
      pixelWidth: calculateRasterSide(width, scale),
      pixelHeight: calculateRasterSide(height, scale),
    };
    this.owner.request(this);
  }

  /** @returns False if the page has no room for the drawing, and the place then stays without one */
  public moveTo(page: UICanvasAtlasPage): boolean {
    this.leave();
    const drawing = this.drawingInternal;
    const room = drawing === null ? null : page.insert(drawing.pixelWidth, drawing.pixelHeight);
    if (room === null) {
      return false;
    }
    this.take(page, room);
    return true;
  }

  /** @param room Room of the page already taken for the drawing of the place */
  public take(page: UICanvasAtlasPage, room: UIPackedRect): void {
    this.leave();
    this.pageInternal = page;
    this.roomInternal = room;
  }

  /** Gives the room back to the page */
  public leave(): void {
    if (this.pageInternal !== null && this.roomInternal !== null) {
      this.pageInternal.remove(this.roomInternal);
    }
    this.pageInternal = null;
    this.roomInternal = null;
  }

  /** Points the element at the part of the page the drawing takes, if it is not there yet */
  public apply(): void {
    const page = this.pageInternal;
    const room = this.roomInternal;
    const drawing = this.drawingInternal;
    if (page === null || room === null || drawing === null) {
      return;
    }
    const { pixelWidth, pixelHeight } = drawing;
    const transform = TEMP_TRANSFORM.set(
      pixelWidth / page.width,
      0,
      (room.x + page.edge) / page.width,
      0,
      pixelHeight / page.height,
      (page.height - room.y - page.edge - pixelHeight) / page.height,
      0,
      0,
      1,
    );
    if (page !== this.appliedPage || !transform.equals(this.textureTransform)) {
      this.appliedPage = page;
      this.textureTransform.copy(transform);
      drawing.content.onPlaceChanged();
    }
  }

  public destroy(): void {
    this.leave();
    this.owner.remove(this);
  }
}

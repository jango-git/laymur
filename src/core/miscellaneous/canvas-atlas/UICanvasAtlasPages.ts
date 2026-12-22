import type { WebGLRenderer } from "three";

import type { UILayer } from "../../layers/UILayer/UILayer.js";
import { UICanvasAtlasBrush } from "./UICanvasAtlasBrush.js";
import { UICanvasAtlasLayer } from "./UICanvasAtlasLayer.js";
import { SHARED_PAGE_EDGE, UICanvasAtlasPage } from "./UICanvasAtlasPage.js";
import type { UICanvasAtlasPlace, UICanvasAtlasPlaceOwner } from "./UICanvasAtlasPlace.js";
import { UIShelfPacker } from "./UIShelfPacker.js";

/** Sides of the smallest and the largest shared page in pixels */
const PAGE_MIN_SIDE = 128;
const PAGE_MAX_SIDE = 2048;
/** Largest part of a new page its first places take, so that later ones find room */
const PAGE_MAX_FILL = 0.8;
/** Area from which content takes a page of its own, in pixels */
const LARGE_AREA = (PAGE_MAX_SIDE * PAGE_MAX_SIDE) / 4;

interface UIPageSize {
  width: number;
  height: number;
}

/** Size of the room of a place on a shared page */
function measureRoom({ drawing }: UICanvasAtlasPlace): UIPageSize {
  return {
    width: (drawing?.pixelWidth ?? 0) + SHARED_PAGE_EDGE * 2,
    height: (drawing?.pixelHeight ?? 0) + SHARED_PAGE_EDGE * 2,
  };
}

/** Whether the content takes a page of its own */
function isLarge(place: UICanvasAtlasPlace): boolean {
  const { width, height } = measureRoom(place);
  return width > PAGE_MAX_SIDE || height > PAGE_MAX_SIDE || width * height > LARGE_AREA;
}

/** Orders places from the highest, which leaves the least room unused on the shelves */
function sortByHeight(places: Iterable<UICanvasAtlasPlace>): UICanvasAtlasPlace[] {
  return [...places].sort((a, b) => {
    const roomA = measureRoom(a);
    const roomB = measureRoom(b);
    return roomB.height - roomA.height || roomB.width - roomA.width;
  });
}

/** Whether a page of the size holds all places and has room to spare */
function fitsPage(places: readonly UICanvasAtlasPlace[], { width, height }: UIPageSize): boolean {
  const rooms = places.map(measureRoom);
  const area = rooms.reduce((sum, room) => sum + room.width * room.height, 0);
  if (area > width * height * PAGE_MAX_FILL) {
    return false;
  }
  const packer = new UIShelfPacker(width, height);
  return rooms.every((room) => packer.insert(room.width, room.height) !== null);
}

/**
 * Finds the smallest page for all places
 * @param places Places from the highest
 * @returns Null if no page holds them all
 */
function findPageSize(places: readonly UICanvasAtlasPlace[]): UIPageSize | null {
  const size = { width: PAGE_MIN_SIDE, height: PAGE_MIN_SIDE };
  while (!fitsPage(places, size)) {
    if (size.width === PAGE_MAX_SIDE && size.height === PAGE_MAX_SIDE) {
      return null;
    }
    if (size.width === size.height) {
      size.width *= 2;
    } else {
      size.height *= 2;
    }
  }
  return size;
}

/**
 * Pages of an atlas drawn by the same processor, and the places on them.
 *
 * A layer finds room for all its places that ask for it at once, after its elements are brought
 * up to date and before it is drawn. It moves only places of its own, since another layer may be
 * drawn with the old ones before it is brought up to date. A layer keeps to one page, so that it
 * stays in one batch. When its page has no room, all its places move to another page in use, or
 * to a new one, that holds them all. If no page is large enough, only the new places take
 * further pages.
 * @internal
 */
export class UICanvasAtlasPages implements UICanvasAtlasPlaceOwner {
  private readonly pages: UICanvasAtlasPage[] = [];
  private readonly layers = new Map<UILayer, UICanvasAtlasLayer>();
  private brush: UICanvasAtlasBrush | null = null;
  /** Renderer the pages are uploaded with, null before the first upload */
  private renderer: WebGLRenderer | null = null;

  /** @param frequentRedraw Whether the content is drawn by the CPU */
  constructor(private readonly frequentRedraw: boolean) {}

  public request(place: UICanvasAtlasPlace): void {
    let layer = this.layers.get(place.layer);
    if (layer === undefined) {
      layer = new UICanvasAtlasLayer(place.layer, this);
      this.layers.set(place.layer, layer);
    }
    layer.request(place);
  }

  public remove(place: UICanvasAtlasPlace): void {
    const layer = this.layers.get(place.layer);
    if (layer?.remove(place) === true) {
      layer.destroy();
      this.layers.delete(place.layer);
    }
    this.removeEmptyPages();
  }

  /**
   * Finds room for the places of a layer that have a new drawing
   * @param places All places of the layer
   * @param requested Places with a new drawing. Those moved to make room are added to it, since
   *   they have to be drawn again.
   */
  public arrange(
    places: ReadonlySet<UICanvasAtlasPlace>,
    requested: Set<UICanvasAtlasPlace>,
  ): void {
    const homeless = [...requested].filter((place) => !place.fitsRoom);
    for (const place of homeless) {
      place.leave();
    }

    const used = this.pages.filter((page) => [...places].some((place) => place.page === page));
    const left: UICanvasAtlasPlace[] = [];
    for (const place of sortByHeight(homeless)) {
      if (isLarge(place)) {
        this.openOwnPage(place);
      } else if (!this.moveToAny(place, used)) {
        left.push(place);
      }
    }

    if (left.length > 0) {
      const all = sortByHeight([...places].filter((place) => !isLarge(place)));
      if (this.moveTogether(all)) {
        for (const place of all) {
          requested.add(place);
        }
      } else {
        this.openSharedPages(left.filter((place) => !this.moveToAny(place, this.pages)));
      }
    }
    if (homeless.length > 0) {
      this.removeEmptyPages();
    }

    for (const place of requested) {
      place.apply();
    }
  }

  /**
   * Draws the places into their rooms
   * @throws If the pages belong to another renderer or the renderer draws with WebGL1
   */
  public draw(renderer: WebGLRenderer, places: ReadonlySet<UICanvasAtlasPlace>): void {
    this.assertRenderer(renderer);
    this.renderer = renderer;
    this.brush ??= new UICanvasAtlasBrush(this.frequentRedraw);
    for (const { page, room, drawing } of places) {
      if (page !== null && room !== null && drawing !== null) {
        this.brush.draw(renderer, page, room, drawing);
      }
    }
    this.brush.rest();
  }

  /** Notes that the context was lost with all pages */
  public forget(): void {
    for (const page of this.pages) {
      page.forget();
    }
  }

  /** @returns False if no shared page of the given ones has room, and the place has none then */
  private moveToAny(place: UICanvasAtlasPlace, pages: readonly UICanvasAtlasPage[]): boolean {
    return pages.some((page) => page.shared && place.moveTo(page));
  }

  /**
   * Moves places to one page, one in use if it has room for them all
   * @param places Places from the highest
   * @returns False if no page holds them all, and the places then stay where they are
   */
  private moveTogether(places: readonly UICanvasAtlasPlace[]): boolean {
    const drawings = places.flatMap(({ drawing }) => (drawing === null ? [] : [drawing]));
    for (const page of this.pages) {
      const rooms = page.shared ? page.insertAll(drawings) : null;
      if (rooms !== null) {
        places.forEach((place, index) => {
          place.take(page, rooms[index]);
        });
        return true;
      }
    }
    const size = findPageSize(places);
    if (size === null) {
      return false;
    }
    this.openSharedPage(size, places);
    return true;
  }

  private openOwnPage(place: UICanvasAtlasPlace): void {
    const { drawing } = place;
    if (drawing !== null) {
      const page = new UICanvasAtlasPage(drawing.pixelWidth, drawing.pixelHeight, false);
      this.pages.push(page);
      place.moveTo(page);
    }
  }

  /** @returns Places the page has no room for */
  private openSharedPage(
    { width, height }: UIPageSize,
    places: readonly UICanvasAtlasPlace[],
  ): UICanvasAtlasPlace[] {
    const page = new UICanvasAtlasPage(width, height, true);
    this.pages.push(page);
    return places.filter((place) => !place.moveTo(page));
  }

  /** Opens as many pages as the places need. A page of the largest size holds at least one. */
  private openSharedPages(places: readonly UICanvasAtlasPlace[]): void {
    let left = places;
    while (left.length > 0) {
      const size = findPageSize(left) ?? { width: PAGE_MAX_SIDE, height: PAGE_MAX_SIDE };
      left = this.openSharedPage(size, left);
    }
  }

  private removeEmptyPages(): void {
    for (let i = this.pages.length - 1; i >= 0; i--) {
      if (this.pages[i].empty) {
        this.pages[i].destroy();
        this.pages.splice(i, 1);
      }
    }
    if (this.pages.length === 0) {
      this.brush = null;
      this.renderer = null;
    }
  }

  private assertRenderer(renderer: WebGLRenderer): void {
    if (this.renderer !== null && this.renderer !== renderer) {
      throw new Error("UICanvasAtlas: layers sharing an atlas are drawn with different renderers");
    }
    if ((renderer.capabilities as { isWebGL2?: boolean }).isWebGL2 === false) {
      throw new Error(
        "UICanvasAtlas: WebGL1 renderers are not supported where WebGL2 is available",
      );
    }
  }
}

import type { UILayer } from "../../layers/UILayer/UILayer.js";
import type { UICanvasPlace } from "../canvas-surface/UICanvasPlace.js";
import { UICanvasSurface } from "../canvas-surface/UICanvasSurface.js";
import { checkWebGL2Support } from "../webglCapabilities.js";
import { UICanvasAtlasPages } from "./UICanvasAtlasPages.js";
import { UICanvasAtlasPlace } from "./UICanvasAtlasPlace.js";

/**
 * Shared textures for `UIText` and `UIGraphics`. Elements of a layer given the same atlas batch
 * together when nothing else is drawn between them. Elements with `frequentRedraw` share textures
 * of their own, apart from the rest.
 *
 * One atlas serves any number of layers drawn with one renderer. Its textures grow with the
 * content and are freed with the elements, so there is nothing to destroy. On WebGL1 the elements
 * keep textures of their own.
 */
export class UICanvasAtlas {
  private readonly pages = new UICanvasAtlasPages(false);
  private readonly frequentPages = new UICanvasAtlasPages(true);

  /**
   * Gives an element a place for its content
   * @param subject Name of the owner, used in errors
   * @param frequentRedraw Whether the content is drawn by the CPU, see `getCanvas2DContext`
   * @internal
   */
  public createPlace(layer: UILayer, subject: string, frequentRedraw: boolean): UICanvasPlace {
    return checkWebGL2Support()
      ? new UICanvasAtlasPlace(frequentRedraw ? this.frequentPages : this.pages, layer)
      : new UICanvasSurface(subject, frequentRedraw);
  }
}

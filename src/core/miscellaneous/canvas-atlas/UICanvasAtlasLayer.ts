import type { WebGLRenderer } from "three";

import type { UILayer } from "../../layers/UILayer/UILayer.js";
import type { UICanvasAtlasPages } from "./UICanvasAtlasPages.js";
import type { UICanvasAtlasPlace } from "./UICanvasAtlasPlace.js";

/**
 * Places of one layer in an atlas. It follows the frames of the layer: the places get their room
 * before the planes are written and are drawn before the layer is.
 * @internal
 */
export class UICanvasAtlasLayer {
  private readonly places = new Set<UICanvasAtlasPlace>();
  /** Places with a drawing not found room for yet */
  private readonly requested = new Set<UICanvasAtlasPlace>();
  /** Places with room whose drawing is not drawn yet */
  private readonly undrawn = new Set<UICanvasAtlasPlace>();

  constructor(
    private readonly layer: UILayer,
    private readonly pages: UICanvasAtlasPages,
  ) {
    layer.signalSynchronized.on(this.handleSynchronized);
    layer.signalPreparing.on(this.handlePreparing);
    layer.signalContextRestored.on(this.handleContextRestored);
  }

  public request(place: UICanvasAtlasPlace): void {
    this.places.add(place);
    this.requested.add(place);
  }

  /** @returns Whether it was the last place */
  public remove(place: UICanvasAtlasPlace): boolean {
    this.places.delete(place);
    this.requested.delete(place);
    this.undrawn.delete(place);
    return this.places.size === 0;
  }

  public destroy(): void {
    this.layer.signalSynchronized.off(this.handleSynchronized);
    this.layer.signalPreparing.off(this.handlePreparing);
    this.layer.signalContextRestored.off(this.handleContextRestored);
  }

  private readonly handleSynchronized = (): void => {
    if (this.requested.size === 0) {
      return;
    }
    this.pages.arrange(this.places, this.requested);
    for (const place of this.requested) {
      this.undrawn.add(place);
    }
    this.requested.clear();
  };

  private readonly handlePreparing = (renderer: WebGLRenderer): void => {
    if (this.undrawn.size === 0) {
      return;
    }
    this.pages.draw(renderer, this.undrawn);
    this.undrawn.clear();
    /* An upload into a part of a texture does not change the version of the texture */
    this.layer.invalidate();
  };

  private readonly handleContextRestored = (): void => {
    this.pages.forget();
    for (const place of this.places) {
      this.undrawn.add(place);
    }
  };
}

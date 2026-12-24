import type { UILayerOrientation } from "../../layers/UILayer/UILayer.Internal.js";

/**
 * Base class for viewport resize policies. Subclass it for a custom scaling rule and pass it to
 * `UIViewportLayer`.
 */
export abstract class UIResizePolicy {
  private versionInternal = 0;

  /**
   * Bumped when a parameter of the policy changes. Every layer using the policy resizes on its
   * next render. One policy may serve several layers.
   */
  public get version(): number {
    return this.versionInternal;
  }

  /** Call it when a parameter of the policy changes */
  protected markChanged(): void {
    this.versionInternal++;
  }

  /**
   * Scale from screen pixels to world units. The layer is the viewport size times this value.
   * @param width Width of the safe area of the layer in pixels, by default of the whole viewport
   * @param height Height of the safe area of the layer in pixels, by default of the whole viewport
   * @param orientation Orientation of the layer at this size
   * @returns World units per pixel
   */
  public abstract calculateScale(
    width: number,
    height: number,
    orientation: UILayerOrientation,
  ): number;
}

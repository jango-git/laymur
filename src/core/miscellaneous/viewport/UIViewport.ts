import type { FerrsignView0 } from "ferrsign";
import { Ferrsign0 } from "ferrsign";

import { screenInsets } from "./UIScreenInsets.js";
import type { UIViewportInsets } from "./UIViewport.Internal.js";
import { areInsetsEqual, VIEWPORT_NO_INSETS } from "./UIViewport.Internal.js";

/**
 * Part of the page a layer covers. It gives the layer its size and the origin of input positions.
 * Sizes and positions are in CSS pixels. Subclass it for a custom area and pass it to
 * `UIViewportLayer`.
 *
 * A viewport passed to a layer belongs to the caller, who destroys it after the layers using it.
 * One viewport may serve several layers.
 */
export abstract class UIViewport {
  protected readonly signalResizedInternal = new Ferrsign0();
  private readonly signalInsetsChangedInternal = new Ferrsign0();
  private insetsInternal = VIEWPORT_NO_INSETS;
  private insetsTracked = false;
  private destroyedInternal = false;

  /** Signal fired when the size changes */
  public get signalResized(): FerrsignView0 {
    return this.signalResizedInternal;
  }

  /** Signal fired when the insets change, after `signalResized` if the size changes with them */
  public get signalInsetsChanged(): FerrsignView0 {
    this.trackInsets();
    return this.signalInsetsChangedInternal;
  }

  /**
   * Strips along the edges covered by the cutouts, rounded corners and system bars of the device,
   * in CSS pixels. A change replaces the object.
   */
  public get insets(): UIViewportInsets {
    this.trackInsets();
    return this.insetsInternal;
  }

  public get destroyed(): boolean {
    return this.destroyedInternal;
  }

  /** Width in CSS pixels, 0 while the area is not laid out */
  public abstract get width(): number;

  /** Height in CSS pixels, 0 while the area is not laid out */
  public abstract get height(): number;

  /**
   * Reads the area again and fires the signals of what changed, for changes the page does not
   * report, such as a move of an element. A layer with `avoidCutouts` calls it on every render.
   */
  public refresh(): void {
    this.applyChanges(false);
  }

  /** Stops tracking the size and the insets. Does nothing if the viewport is already destroyed. */
  public destroy(): void {
    if (this.destroyedInternal) {
      return;
    }
    this.destroyedInternal = true;
    if (this.insetsTracked) {
      screenInsets.removeListener(this.onScreenInsetsChange);
      this.insetsInternal = VIEWPORT_NO_INSETS;
    }
    this.destroyInternal();
  }

  /**
   * Insets of the viewport at its current place on the page. None unless the subclass tells them.
   * @param screen Insets of the whole browser window
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- For subclasses
  protected calculateInsets(screen: UIViewportInsets): UIViewportInsets {
    return VIEWPORT_NO_INSETS;
  }

  /**
   * Updates the insets and fires the signals. Both the size and the insets are new by then.
   * @param resized Whether the size changed
   */
  protected applyChanges(resized: boolean): void {
    if (resized) {
      screenInsets.measure();
    }
    const insetsChanged = this.updateInsets();
    if (resized) {
      this.signalResizedInternal.emit();
    }
    if (insetsChanged) {
      this.signalInsetsChangedInternal.emit();
    }
  }

  /** Starts with the first use of the insets, since most viewports do without them */
  private trackInsets(): void {
    if (this.insetsTracked || this.destroyedInternal) {
      return;
    }
    this.insetsTracked = true;
    screenInsets.addListener(this.onScreenInsetsChange);
    this.updateInsets();
  }

  /** @returns Whether the insets changed */
  private updateInsets(): boolean {
    if (!this.insetsTracked || this.destroyedInternal) {
      return false;
    }
    const insets = this.calculateInsets(screenInsets.current);
    if (areInsetsEqual(insets, this.insetsInternal)) {
      return false;
    }
    this.insetsInternal = insets;
    return true;
  }

  private readonly onScreenInsetsChange = (): void => {
    this.refresh();
  };

  /**
   * Converts a position on the page to the viewport, with the origin at the bottom-left corner
   * and y up.
   * @param clientX Horizontal position relative to the browser viewport, as in `PointerEvent`
   * @param clientY Vertical position relative to the browser viewport, as in `PointerEvent`
   */
  public abstract toLocal<T extends { x: number; y: number }>(
    clientX: number,
    clientY: number,
    result: T,
  ): T;

  /** Releases what the viewport listens to */
  protected abstract destroyInternal(): void;
}

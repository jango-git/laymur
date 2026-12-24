import type { UIViewportInsets } from "./UIViewport.Internal.js";
import { areInsetsEqual, VIEWPORT_NO_INSETS } from "./UIViewport.Internal.js";

/** Page elements the insets are measured by, and the observer of their size */
interface ScreenInsetsProbes {
  readonly leftTop: HTMLElement;
  readonly rightBottom: HTMLElement;
  readonly observer: ResizeObserver;
}

/** Invisible page element whose size equals two insets of the screen */
function createProbe(widthInset: string, heightInset: string): HTMLElement {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;left:0;top:0;margin:0;padding:0;border:0;min-width:0;min-height:0;" +
    "max-width:none;max-height:none;visibility:hidden;pointer-events:none;width:0;height:0;" +
    `width:env(safe-area-inset-${widthInset},0px);height:env(safe-area-inset-${heightInset},0px)`;
  document.documentElement.appendChild(probe);
  return probe;
}

/**
 * Strips along the edges of the page covered by the cutouts, rounded corners and system bars of
 * the device. The browser reports them to CSS only, so they are read from the size of two page
 * elements, which exist while there are listeners. Each side has a dimension of its own, so a
 * change of any side is noticed.
 */
class UIScreenInsets {
  private readonly listeners = new Set<() => void>();
  private probes: ScreenInsetsProbes | null = null;
  private currentInternal = VIEWPORT_NO_INSETS;

  /** Insets last measured, none without listeners. A change replaces the object. */
  public get current(): UIViewportInsets {
    return this.currentInternal;
  }

  /** @param listener Called when the browser reports other insets */
  public addListener(listener: () => void): void {
    this.listeners.add(listener);
    if (this.probes === null) {
      this.probes = {
        leftTop: createProbe("left", "top"),
        rightBottom: createProbe("right", "bottom"),
        observer: new ResizeObserver(this.onProbeResize),
      };
      this.probes.observer.observe(this.probes.leftTop);
      this.probes.observer.observe(this.probes.rightBottom);
      this.measure();
    }
  }

  public removeListener(listener: () => void): void {
    this.listeners.delete(listener);
    if (this.listeners.size === 0 && this.probes !== null) {
      this.probes.observer.disconnect();
      this.probes.leftTop.remove();
      this.probes.rightBottom.remove();
      this.probes = null;
      this.currentInternal = VIEWPORT_NO_INSETS;
    }
  }

  /** Reads the insets at once, for a resize handled before the browser reports their change */
  public measure(): void {
    if (this.probes === null) {
      return;
    }
    const leftTop = this.probes.leftTop.getBoundingClientRect();
    const rightBottom = this.probes.rightBottom.getBoundingClientRect();
    const measured = {
      left: leftTop.width,
      right: rightBottom.width,
      top: leftTop.height,
      bottom: rightBottom.height,
    };
    if (!areInsetsEqual(measured, this.currentInternal)) {
      this.currentInternal = measured;
    }
  }

  /** Every listener is called, since one of them may have measured the change already */
  private readonly onProbeResize = (): void => {
    this.measure();
    for (const listener of this.listeners) {
      listener();
    }
  };
}

/** The one instance of the page, shared by every viewport */
export const screenInsets = new UIScreenInsets();

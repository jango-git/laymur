import type { UIViewportInsets } from "./UIViewport.Internal.js";
import { UIViewport } from "./UIViewport.js";

/**
 * Part of an element covered by a strip along an edge of the window
 * @param strip Thickness of the strip
 * @param gap Distance from the edge of the window to the element, negative for an element
 *   reaching beyond it
 * @param size Size of the element across the strip
 */
function calculateCover(strip: number, gap: number, size: number): number {
  return strip > 0 ? Math.min(Math.max(strip - gap, 0), size) : 0;
}

/**
 * An element of the page, usually the canvas of the renderer. For a canvas that does not fill
 * the window, such as an editor preview or a canvas with page margins. The size follows the
 * element's box as laid out, including CSS transforms. The insets are the parts of the screen
 * insets over the element.
 */
export class UIElementViewport extends UIViewport {
  private readonly elementInternal: Element;
  private readonly observer: ResizeObserver;
  /** Box of the element as last read */
  private rect: DOMRect;

  /**
   * @param element Element whose box the viewport follows
   */
  constructor(element: Element) {
    super();
    this.elementInternal = element;
    this.rect = element.getBoundingClientRect();
    this.observer = new ResizeObserver(this.onResize);
    this.observer.observe(element);
  }

  public get element(): Element {
    return this.elementInternal;
  }

  public get width(): number {
    return this.rect.width;
  }

  public get height(): number {
    return this.rect.height;
  }

  public override refresh(): void {
    const last = this.rect;
    this.rect = this.elementInternal.getBoundingClientRect();
    this.applyChanges(this.rect.width !== last.width || this.rect.height !== last.height);
  }

  /**
   * The box is read on every call, since the element may move without resizing, as on scroll, or
   * change size through a CSS transform, which the resize observer does not report
   */
  public toLocal<T extends { x: number; y: number }>(
    clientX: number,
    clientY: number,
    result: T,
  ): T {
    this.refresh();
    result.x = clientX - this.rect.left;
    result.y = this.rect.bottom - clientY;
    return result;
  }

  protected override calculateInsets(screen: UIViewportInsets): UIViewportInsets {
    const { left, right, top, bottom, width, height } = this.rect;
    return {
      left: calculateCover(screen.left, left, width),
      right: calculateCover(screen.right, window.innerWidth - right, width),
      top: calculateCover(screen.top, top, height),
      bottom: calculateCover(screen.bottom, window.innerHeight - bottom, height),
    };
  }

  protected destroyInternal(): void {
    this.observer.disconnect();
  }

  private readonly onResize = (): void => {
    this.refresh();
  };
}

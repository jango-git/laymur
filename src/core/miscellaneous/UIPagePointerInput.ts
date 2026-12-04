/** Pointer events of the page, as a layer taking the input of the page by itself handles them */
export interface UIPagePointerHandlers {
  onPointerDown(event: PointerEvent): void;
  onPointerMove(event: PointerEvent): void;
  onPointerUp(event: PointerEvent): void;
  onPointerCancel(event: PointerEvent): void;
  /**
   * Called when the window loses focus or the page is hidden. No release of the pressed pointers
   * follows.
   */
  onFocusLost(): void;
}

/**
 * Listens to the pointer events of the window, so that presses on HTML elements over the canvas
 * and releases outside it are seen too
 * @internal
 */
export class UIPagePointerInput {
  constructor(private readonly handlers: UIPagePointerHandlers) {
    window.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerCancel);
    window.addEventListener("blur", this.onFocusLost);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
  }

  public destroy(): void {
    window.removeEventListener("pointerdown", this.onPointerDown);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("pointercancel", this.onPointerCancel);
    window.removeEventListener("blur", this.onFocusLost);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.handlers.onPointerDown(event);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    this.handlers.onPointerMove(event);
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    this.handlers.onPointerUp(event);
  };

  private readonly onPointerCancel = (event: PointerEvent): void => {
    this.handlers.onPointerCancel(event);
  };

  private readonly onFocusLost = (): void => {
    this.handlers.onFocusLost();
  };

  private readonly onVisibilityChange = (): void => {
    if (document.visibilityState === "hidden") {
      this.handlers.onFocusLost();
    }
  };
}

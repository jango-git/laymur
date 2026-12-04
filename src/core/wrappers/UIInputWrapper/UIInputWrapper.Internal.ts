/**
 * Pointer callbacks of an input catcher. Positions are in layer coordinates.
 *
 * A catcher that catches a press captures the pointer. Until it is released or cancelled, the
 * moves, the release and the cancel of that pointer go to this catcher only, wherever they are,
 * and exactly one release or cancel ends the capture.
 */
export interface UIInputCatcherCallbacks {
  /** Returns true to catch the press, so catchers below do not get it and the pointer is captured */
  catchPointerDown: (x: number, y: number, identifier: number) => boolean;
  /** Returns true to stop the event for catchers below. Ignored for a captured pointer. */
  catchPointerMove: (x: number, y: number, identifier: number) => boolean;
  /**
   * Returns true to stop the event for catchers below. Ignored for a captured pointer.
   * `hovering` is true for a pointer that stays over the page after the release, as a mouse
   * does, and its next events come with the same identifier.
   */
  catchPointerUp: (x: number, y: number, identifier: number, hovering: boolean) => boolean;
  /**
   * The pointer is gone for this catcher, so it drops what it knows of it. Called when a pressed
   * pointer is cancelled (by the browser or by the layer), on the catcher that captured it, or
   * on every active catcher if nobody did, since a cancel is not hit-tested; on every other
   * active catcher when one captures the pointer; and on the catchers below one that catches a
   * move or release of a pointer nobody captured. Comes without a position, since the browser
   * reports none worth using and the catcher knows the last one it saw.
   */
  catchPointerCancel: (identifier: number) => void;
}

export interface UIInputWrapperView {
  /** Creates a catcher placed in the order by the given entry of the order wrapper */
  createInputCatcher(callbacks: UIInputCatcherCallbacks, orderHandler: number): number;
  destroyInputCatcher(handler: number): void;
  getActive(handler: number): boolean;
  setActive(handler: number, active: boolean): void;
}

export interface UIInputWrapperCatcher extends UIInputCatcherCallbacks {
  handler: number;
  /** Entry of the order wrapper placing the catcher */
  orderHandler: number;
  active: boolean;
}

/** A pressed pointer, not released or cancelled yet */
export interface UIInputWrapperPointer {
  /** Catcher that caught the press and holds the pointer, null if none did */
  catcher: UIInputWrapperCatcher | null;
  /** Last known position, reported when the layer cancels the pointer */
  x: number;
  y: number;
}

/** Strips along the edges of a viewport, in CSS pixels */
export interface UIViewportInsets {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export const VIEWPORT_NO_INSETS: UIViewportInsets = { left: 0, right: 0, top: 0, bottom: 0 };

export function areInsetsEqual(a: UIViewportInsets, b: UIViewportInsets): boolean {
  return a.left === b.left && a.right === b.right && a.top === b.top && a.bottom === b.bottom;
}

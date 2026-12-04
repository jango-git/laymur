/**
 * Screen orientations of the layer a constraint is active in. Flags combine with `|`, so
 * `UIOrientation.VERTICAL | UIOrientation.SQUARE` is active in portrait and square.
 */
export enum UIOrientation {
  /** Landscape (width > height) */
  HORIZONTAL = 1,
  /** Portrait (height >= width) */
  VERTICAL = 2,
  /** Square, the aspect within the `squareAspectRange` of the layer */
  SQUARE = 4,
  /** Active in any orientation */
  ALWAYS = 7,
}

/** ALWAYS when undefined */
export function resolveOrientation(orientation?: UIOrientation): UIOrientation {
  return orientation ?? UIOrientation.ALWAYS;
}

export function isOrientationIncluded(
  orientations: UIOrientation,
  layerOrientation: UIOrientation,
): boolean {
  return (orientations & layerOrientation) !== 0;
}

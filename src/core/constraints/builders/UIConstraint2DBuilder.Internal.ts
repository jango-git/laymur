import type { UIOrientation } from "../../miscellaneous/UIOrientation.js";
import type { UIPriority } from "../../miscellaneous/UIPriority.js";
import type { UIRelation } from "../../miscellaneous/UIRelation.js";

export interface UIType2DObject<T> {
  /** Horizontal value */
  h?: T;
  /** Vertical value */
  v?: T;
}

/** Horizontal and vertical values as object, tuple, or single value */
export type UIType2D<T> = UIType2DObject<T> | [T, T] | T;

/** Converts a tuple or a single value to the object form. A single value applies to both axes. */
export function normalizeUIType2D<T>(value: UIType2D<T> | undefined): UIType2DObject<T> {
  if (value === undefined) {
    return {};
  }
  if (Array.isArray(value)) {
    return { h: value[0], v: value[1] };
  }
  if (typeof value === "object" && value !== null && ("h" in value || "v" in value)) {
    return value;
  }
  return { h: value as T, v: value as T };
}

export interface UIConstraint2DOptions {
  priority: UIType2D<UIPriority>;
  relation: UIType2D<UIRelation>;
  orientation: UIType2D<UIOrientation>;
}

export interface UIConstraintSize2DOptions extends UIConstraint2DOptions {
  /** Width and height */
  size: UIType2D<number>;
}

export interface UIConstraintDistance2DOptions extends UIConstraint2DOptions {
  anchorA: UIType2D<number>;
  anchorB: UIType2D<number>;
  /** Distance from the anchor on A to the anchor on B (B - A) */
  distance: UIType2D<number>;
}

export interface UIConstraintProportion2DOptions extends UIConstraint2DOptions {
  /** Multiplier in size of A * proportion = size of B */
  proportion: UIType2D<number>;
}

export interface UIConstraintInterpolation2DOptions extends UIConstraint2DOptions {
  anchorA: UIType2D<number>;
  anchorB: UIType2D<number>;
  anchorC: UIType2D<number>;
  /** Interpolation factor (0 = A position, 1 = B position) */
  t: UIType2D<number>;
}

/** Horizontal and vertical constraint pair */
export interface UIConstraint2DResult<TH, TV> {
  /** Horizontal constraint */
  h: TH;
  /** Vertical constraint */
  v: TV;
}

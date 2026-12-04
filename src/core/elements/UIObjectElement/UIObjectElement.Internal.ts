import type { Matrix4 } from "three";

import type { UIDrawnElementOptions } from "../UIDrawnElement/UIDrawnElement.Internal.js";

/** How the content rectangle of an object is placed into the element box */
export enum UIObjectFitMode {
  /**
   * Scales each axis on its own, so the content rectangle fills the box exactly, the way UIImage
   * stretches its texture. Pair it with UIAspectConstraint to keep the proportions.
   */
  STRETCH = 0,
  /**
   * Scales both axes by the same factor, so the whole content rectangle fits into the box,
   * centered along the axis with spare room
   */
  CONTAIN = 1,
}

/** Rectangle in the XY plane of an object, in its own units, y up */
export interface UIContentRect {
  /** Left edge */
  x: number;
  /** Bottom edge */
  y: number;
  width: number;
  height: number;
}

export interface UIObjectElementOptions extends UIDrawnElementOptions {
  /**
   * Rectangle of the object mapped onto the element box. Defaults to the bounds of the object in
   * its XY plane as it is when the element is created.
   */
  contentRect: UIContentRect;
  /** How the content rectangle is placed into the box */
  fitMode: UIObjectFitMode;
  /**
   * The materials of the object write sRGB-encoded color already, as those of Spine skeletons
   * do, so they are not converted on a layer writing `UIColorOutput.SRGB`. Fixed for the life of
   * the element.
   */
  materialsWriteSRGB: boolean;
}

export const OBJECT_ELEMENT_DEFAULT_FIT_MODE = UIObjectFitMode.STRETCH;

export function assertValidContentRect(rect: UIContentRect, subject: string): void {
  if (!Number.isFinite(rect.x) || !Number.isFinite(rect.y)) {
    throw new Error(`${subject}: x and y must be finite numbers, got ${rect.x}, ${rect.y}`);
  }
  if (!(rect.width > 0) || !(rect.height > 0) || !Number.isFinite(rect.width + rect.height)) {
    throw new Error(
      `${subject}: width and height must be positive finite numbers, got ${rect.width}, ${rect.height}`,
    );
  }
}

/**
 * Builds the matrix that takes the object to the unit square of the element box (0,0 =
 * bottom-left, 1,1 = top-right). Multiplied after the element transform, which maps the unit
 * square onto the box, it places the content rectangle into the box. Z is left as it is.
 * @param target Matrix to write into
 * @returns The target matrix
 */
export function composeContentMatrix(
  target: Matrix4,
  rect: UIContentRect,
  fitMode: UIObjectFitMode,
  width: number,
  height: number,
): Matrix4 {
  let scaleX = 1 / rect.width;
  let scaleY = 1 / rect.height;
  let offsetX = 0;
  let offsetY = 0;
  if (fitMode === UIObjectFitMode.CONTAIN) {
    const scale = Math.min(width / rect.width, height / rect.height);
    scaleX = scale / width;
    scaleY = scale / height;
    offsetX = (1 - rect.width * scaleX) / 2;
    offsetY = (1 - rect.height * scaleY) / 2;
  }
  /* prettier-ignore */
  return target.set(
    scaleX, 0, 0, offsetX - rect.x * scaleX,
    0, scaleY, 0, offsetY - rect.y * scaleY,
    0, 0, 1, 0,
    0, 0, 0, 1,
  );
}

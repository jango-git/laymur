import type { UIInsets } from "../../miscellaneous/insets/UIInsets.js";
import type { UILayerElement, UIPlaneElement } from "../../miscellaneous/shared.js";
import { UIPriority } from "../../miscellaneous/UIPriority.js";
import type { UIViewportInsets } from "../../miscellaneous/viewport/UIViewport.Internal.js";
import type { UISolverVariable } from "../../wrappers/UISolverWrapper/UISolverWrapper.Internal.js";
import type { UILayer } from "../UILayer/UILayer.js";

/** Safe area in viewport pixels, with the origin at the bottom-left corner of the viewport */
export interface UISafeRectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Viewport without its insets, each side taking the larger of the least inset and the cutout.
 * Insets that leave nothing of an axis are ignored on it.
 * @param width Width of the viewport
 * @param height Height of the viewport
 * @param minimumInsets Least insets
 * @param cutouts Insets of the viewport, null to leave them out of account
 */
export function calculateSafeRectangle(
  width: number,
  height: number,
  minimumInsets: UIInsets,
  cutouts: UIViewportInsets | null,
): UISafeRectangle {
  const left = Math.max(minimumInsets.left, cutouts?.left ?? 0);
  const right = Math.max(minimumInsets.right, cutouts?.right ?? 0);
  const top = Math.max(minimumInsets.top, cutouts?.top ?? 0);
  const bottom = Math.max(minimumInsets.bottom, cutouts?.bottom ?? 0);
  const fitsWidth = left + right < width;
  const fitsHeight = top + bottom < height;
  return {
    x: fitsWidth ? left : 0,
    y: fitsHeight ? bottom : 0,
    width: fitsWidth ? width - left - right : width,
    height: fitsHeight ? height - top - bottom : height,
  };
}

/**
 * Part of a layer left after its insets, to lay elements out against in place of the layer. The
 * layer moves it, constraints do not. See `UIViewportLayer.safeArea`.
 */
export class UISafeArea implements UILayerElement, UIPlaneElement {
  /** Solver variable for x coordinate */
  public readonly xVariable: UISolverVariable;
  /** Solver variable for y coordinate */
  public readonly yVariable: UISolverVariable;
  /** Solver variable for width */
  public readonly wVariable: UISolverVariable;
  /** Solver variable for height */
  public readonly hVariable: UISolverVariable;

  /**
   * Takes the whole layer until placed
   * @internal
   */
  constructor(public readonly layer: UILayer) {
    const solverWrapper = layer.solverWrapper;
    this.xVariable = solverWrapper.createVariable(layer.x, UIPriority.P0);
    this.yVariable = solverWrapper.createVariable(layer.y, UIPriority.P0);
    this.wVariable = solverWrapper.createVariable(layer.width, UIPriority.P0);
    this.hVariable = solverWrapper.createVariable(layer.height, UIPriority.P0);
  }

  /** Whether the layer is destroyed */
  public get destroyed(): boolean {
    return this.layer.destroyed;
  }

  /** X coordinate of the left edge in layer units */
  public get x(): number {
    return this.layer.solverWrapper.readVariableValue(this.xVariable);
  }

  /** Y coordinate of the bottom edge in layer units */
  public get y(): number {
    return this.layer.solverWrapper.readVariableValue(this.yVariable);
  }

  /** Width in layer units */
  public get width(): number {
    return this.layer.solverWrapper.readVariableValue(this.wVariable);
  }

  /** Height in layer units */
  public get height(): number {
    return this.layer.solverWrapper.readVariableValue(this.hVariable);
  }

  /** X coordinate of the right edge in layer units */
  public get oppositeX(): number {
    return this.x + this.width;
  }

  /** Y coordinate of the top edge in layer units */
  public get oppositeY(): number {
    return this.y + this.height;
  }

  /** X coordinate of the center in layer units */
  public get centerX(): number {
    return this.x + this.width / 2;
  }

  /** Y coordinate of the center in layer units */
  public get centerY(): number {
    return this.y + this.height / 2;
  }

  /**
   * @param rectangle Safe area in viewport pixels
   * @param scale Layer units per viewport pixel
   * @internal
   */
  public place(rectangle: UISafeRectangle, scale: number): void {
    const solverWrapper = this.layer.solverWrapper;
    solverWrapper.suggestVariableValue(this.xVariable, rectangle.x * scale);
    solverWrapper.suggestVariableValue(this.yVariable, rectangle.y * scale);
    solverWrapper.suggestVariableValue(this.wVariable, rectangle.width * scale);
    solverWrapper.suggestVariableValue(this.hVariable, rectangle.height * scale);
  }
}

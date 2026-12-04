import type { UIPlaneElement, UIPointElement } from "../../miscellaneous/shared.js";
import { UIInterpolationConstraint } from "../UIInterpolationConstraint/UIInterpolationConstraint.js";
import type { UIVerticalInterpolationConstraintOptions } from "./UIVerticalInterpolationConstraint.Internal.js";

/** Positions element C vertically between A and B by the interpolation factor `t` */
export class UIVerticalInterpolationConstraint extends UIInterpolationConstraint {
  constructor(
    a: UIPointElement | UIPlaneElement,
    b: UIPointElement | UIPlaneElement,
    c: UIPointElement | UIPlaneElement,
    options: Partial<UIVerticalInterpolationConstraintOptions> = {},
  ) {
    super(a, b, c, options, true);
  }
}

import type { UIPlaneElement, UIPointElement } from "../../miscellaneous/shared.js";
import { UIInterpolationConstraint } from "../UIInterpolationConstraint/UIInterpolationConstraint.js";
import type { UIHorizontalInterpolationConstraintOptions } from "./UIHorizontalInterpolationConstraint.Internal.js";

/** Positions element C horizontally between A and B by the interpolation factor `t` */
export class UIHorizontalInterpolationConstraint extends UIInterpolationConstraint {
  constructor(
    a: UIPointElement | UIPlaneElement,
    b: UIPointElement | UIPlaneElement,
    c: UIPointElement | UIPlaneElement,
    options: Partial<UIHorizontalInterpolationConstraintOptions> = {},
  ) {
    super(a, b, c, options, false);
  }
}

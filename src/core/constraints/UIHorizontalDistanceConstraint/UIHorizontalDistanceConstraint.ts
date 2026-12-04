import type { UIPlaneElement, UIPointElement } from "../../miscellaneous/shared.js";
import { UIDistanceConstraint } from "../UIDistanceConstraint/UIDistanceConstraint.js";
import type { UIHorizontalDistanceConstraintOptions } from "./UIHorizontalDistanceConstraint.Internal.js";

/** Maintains horizontal distance between elements with configurable anchors */
export class UIHorizontalDistanceConstraint extends UIDistanceConstraint {
  constructor(
    a: UIPointElement | UIPlaneElement,
    b: UIPointElement | UIPlaneElement,
    options: Partial<UIHorizontalDistanceConstraintOptions> = {},
  ) {
    super(a, b, options, false);
  }
}

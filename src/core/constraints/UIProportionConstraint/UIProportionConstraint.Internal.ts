import { assertValidPositiveNumber } from "../../miscellaneous/asserts.js";
import type { UISingleParameterConstraintOptions } from "../UISingleParameterConstraint/UISingleParameterConstraint.Internal.js";

export interface UIProportionConstraintOptions extends UISingleParameterConstraintOptions {
  /** Multiplier in size of A * proportion = size of B. Default: 1. */
  proportion: number;
}

/** Outside production builds, throws if the proportion is not a positive number. */
export function assertValidProportionConstraintOptions(
  options: Partial<UIProportionConstraintOptions>,
): void {
  if (process.env.NODE_ENV !== "production") {
    if (options.proportion !== undefined) {
      assertValidPositiveNumber(
        options.proportion,
        "UIProportionConstraint.constructor.options.proportion",
      );
    }
  }
}

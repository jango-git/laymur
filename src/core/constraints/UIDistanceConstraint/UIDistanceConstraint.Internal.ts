import { assertValidNumber } from "../../miscellaneous/asserts.js";
import type { UISingleParameterConstraintOptions } from "../UISingleParameterConstraint/UISingleParameterConstraint.Internal.js";

export interface UIDistanceConstraintOptions extends UISingleParameterConstraintOptions {
  /** Anchor on element A (0 = left or bottom, 0.5 = center, 1 = right or top) */
  anchorA: number;
  /** Anchor on element B (0 = left or bottom, 0.5 = center, 1 = right or top) */
  anchorB: number;
  /** Distance from the anchor on A to the anchor on B (B - A) in world units. Default: 0. */
  distance: number;
}

/** Outside production builds, throws if an anchor or the distance is not a finite number. */
export function assertValidDistanceConstraintOptions(
  options: Partial<UIDistanceConstraintOptions>,
): void {
  if (process.env.NODE_ENV !== "production") {
    if (options.anchorA !== undefined) {
      assertValidNumber(options.anchorA, "UIDistanceConstraint.constructor.options.anchorA");
    }
    if (options.anchorB !== undefined) {
      assertValidNumber(options.anchorB, "UIDistanceConstraint.constructor.options.anchorB");
    }
    if (options.distance !== undefined) {
      assertValidNumber(options.distance, "UIDistanceConstraint.constructor.options.distance");
    }
  }
}

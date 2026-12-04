import type { UISingleParameterConstraintOptions } from "../UISingleParameterConstraint/UISingleParameterConstraint.Internal.js";

export interface UIWidthConstraintOptions extends UISingleParameterConstraintOptions {
  /** Target width in world units */
  width: number;
}

import type { UISingleParameterConstraintOptions } from "../UISingleParameterConstraint/UISingleParameterConstraint.Internal.js";

export interface UIHeightConstraintOptions extends UISingleParameterConstraintOptions {
  /** Target height in world units */
  height: number;
}

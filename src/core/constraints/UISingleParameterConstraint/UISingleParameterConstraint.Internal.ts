import type { UIOrientation } from "../../miscellaneous/UIOrientation.js";
import type { UIPriority } from "../../miscellaneous/UIPriority.js";
import type { UIRelation } from "../../miscellaneous/UIRelation.js";

export interface UISingleParameterConstraintOptions {
  /** Name used in solver conflict warnings. Default: empty. */
  name: string;
  /** Default: `UIPriority.P0` (required) */
  priority: UIPriority;
  /** Default: `UIRelation.EQUAL` */
  relation: UIRelation;
  /** Layer orientations the constraint is active in. Default: `UIOrientation.ALWAYS`. */
  orientation: UIOrientation;
}

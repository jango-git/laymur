import type { UIOrientation } from "../../miscellaneous/UIOrientation.js";

export const COVER_CONSTRAINT_DEFAULT_ANCHOR = 0.5;

export interface UICoverConstraintBuilderOptions {
  /** Keeps the aspect of the active element with a `UIAspectConstraint`. Default: true. */
  keepActiveAspect: boolean;
  /** Horizontal anchor on both elements (0 = left, 0.5 = center, 1 = right). Default: 0.5. */
  anchorH: number;
  /** Vertical anchor on both elements (0 = bottom, 0.5 = center, 1 = top). Default: 0.5. */
  anchorV: number;
  /** Layer orientations the constraints are active in. Default: `UIOrientation.ALWAYS`. */
  orientation: UIOrientation;
}

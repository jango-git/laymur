import { assertNotDestroyed, assertValidPositiveNumber } from "../../miscellaneous/asserts.js";
import type { UILayerElement, UIPlaneElement } from "../../miscellaneous/shared.js";
import { UIExpression } from "../../miscellaneous/UIExpression.js";
import { assertValidConstraintElement } from "../constraintAsserts.js";
import { UISingleParameterConstraint } from "../UISingleParameterConstraint/UISingleParameterConstraint.js";
import type { UIHeightConstraintOptions } from "./UIHeightConstraint.Internal.js";

/** Fixes element height to constant value */
export class UIHeightConstraint extends UISingleParameterConstraint {
  private heightInternal: number;

  /**
   * @param options Height configuration. Without a height, the current height of the element.
   */
  constructor(
    public readonly element: UIPlaneElement & UILayerElement,
    options: Partial<UIHeightConstraintOptions> = {},
  ) {
    if (process.env.NODE_ENV !== "production" && options.height !== undefined) {
      assertValidPositiveNumber(options.height, "UIHeightConstraint.constructor.options.height");
    }

    super(assertValidConstraintElement(element, "UIHeightConstraint.constructor"), options);

    this.heightInternal = options.height ?? element.height;
    this.create();
  }

  /** Current height in world units */
  public get height(): number {
    return this.heightInternal;
  }

  public set height(value: number) {
    assertNotDestroyed(this, "constraint", "UIHeightConstraint.height");
    assertValidPositiveNumber(value, "UIHeightConstraint.height");
    if (this.heightInternal !== value) {
      this.heightInternal = value;
      this.applyExpression();
    }
  }

  /** Size of the element minus the held one */
  protected override buildExpression(): UIExpression {
    return new UIExpression(-this.heightInternal).plus(this.element.hVariable, 1);
  }
}

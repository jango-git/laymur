import { assertNotDestroyed, assertValidPositiveNumber } from "../../miscellaneous/asserts.js";
import type { UILayerElement, UIPlaneElement } from "../../miscellaneous/shared.js";
import { UIExpression } from "../../miscellaneous/UIExpression.js";
import { assertValidConstraintElement } from "../constraintAsserts.js";
import { UISingleParameterConstraint } from "../UISingleParameterConstraint/UISingleParameterConstraint.js";
import type { UIWidthConstraintOptions } from "./UIWidthConstraint.Internal.js";

/** Fixes element width to constant value */
export class UIWidthConstraint extends UISingleParameterConstraint {
  private widthInternal: number;

  /**
   * @param options Width configuration. Without a width, the current width of the element.
   */
  constructor(
    public readonly element: UIPlaneElement & UILayerElement,
    options: Partial<UIWidthConstraintOptions> = {},
  ) {
    if (process.env.NODE_ENV !== "production" && options.width !== undefined) {
      assertValidPositiveNumber(options.width, "UIWidthConstraint.constructor.options.width");
    }

    super(assertValidConstraintElement(element, "UIWidthConstraint.constructor"), options);

    this.widthInternal = options.width ?? element.width;
    this.create();
  }

  /** Current width in world units */
  public get width(): number {
    return this.widthInternal;
  }

  public set width(value: number) {
    assertNotDestroyed(this, "constraint", "UIWidthConstraint.width");
    assertValidPositiveNumber(value, "UIWidthConstraint.width");
    if (this.widthInternal !== value) {
      this.widthInternal = value;
      this.applyExpression();
    }
  }

  /** Size of the element minus the held one */
  protected override buildExpression(): UIExpression {
    return new UIExpression(-this.widthInternal).plus(this.element.wVariable, 1);
  }
}

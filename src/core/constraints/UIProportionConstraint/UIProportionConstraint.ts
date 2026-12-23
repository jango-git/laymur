import { assertNotDestroyed, assertValidPositiveNumber } from "../../miscellaneous/asserts.js";
import type { UIPlaneElement } from "../../miscellaneous/shared.js";
import { UIExpression } from "../../miscellaneous/UIExpression.js";
import { assertValidConstraintArguments } from "../constraintAsserts.js";
import { UISingleParameterConstraint } from "../UISingleParameterConstraint/UISingleParameterConstraint.js";
import type { UIProportionConstraintOptions } from "./UIProportionConstraint.Internal.js";
import { assertValidProportionConstraintOptions } from "./UIProportionConstraint.Internal.js";

/** Maintains proportional size relationship along one axis (size of A * proportion = size of B) */
export abstract class UIProportionConstraint extends UISingleParameterConstraint {
  private proportionInternal: number;

  /** @param vertical True to relate heights, false to relate widths */
  constructor(
    public readonly a: UIPlaneElement,
    public readonly b: UIPlaneElement,
    options: Partial<UIProportionConstraintOptions>,
    private readonly vertical: boolean,
  ) {
    assertValidProportionConstraintOptions(options);

    super(assertValidConstraintArguments(a, b, "UIProportionConstraint.constructor"), options);

    this.proportionInternal = options.proportion ?? 1;
    this.create();
  }

  public get proportion(): number {
    return this.proportionInternal;
  }

  public set proportion(value: number) {
    assertNotDestroyed(this, "constraint", "UIProportionConstraint.proportion");
    assertValidPositiveNumber(value, "UIProportionConstraint.proportion");
    if (this.proportionInternal !== value) {
      this.proportionInternal = value;
      this.applyExpression();
    }
  }

  /** Size of B - size of A * proportion */
  protected override buildExpression(): UIExpression {
    const { a, b, vertical } = this;
    return new UIExpression()
      .plus(vertical ? b.hVariable : b.wVariable, 1)
      .minus(vertical ? a.hVariable : a.wVariable, this.proportionInternal);
  }
}

import type { UILayer } from "../layers/UILayer/UILayer.js";
import { assertNotDestroyed } from "../miscellaneous/asserts.js";
import { UIExpression } from "../miscellaneous/UIExpression.js";
import { assertValidConstraintLayer } from "./constraintAsserts.js";
import type { UISingleParameterConstraintOptions } from "./UISingleParameterConstraint/UISingleParameterConstraint.Internal.js";
import { UISingleParameterConstraint } from "./UISingleParameterConstraint/UISingleParameterConstraint.js";

/**
 * Constraint `lhs relation rhs` between arbitrary expressions. The constraint copies the
 * expressions, so later changes to them take effect only through `setLHS` and `setRHS`.
 */
export class UICustomConstraint extends UISingleParameterConstraint {
  private lhsInternal: UIExpression;
  private rhsInternal: UIExpression;

  /**
   * @param layer Layer whose solver variables the expressions use
   * @throws If an expression uses a variable the layer does not have
   */
  constructor(
    layer: UILayer,
    lhs: UIExpression,
    rhs: UIExpression,
    options: Partial<UISingleParameterConstraintOptions> = {},
  ) {
    super(assertValidConstraintLayer(layer, "UICustomConstraint.constructor"), options);

    this.lhsInternal = lhs.clone();
    this.rhsInternal = rhs.clone();

    this.create();
  }

  /** Left-hand side expression */
  public get lhs(): UIExpression {
    return this.lhsInternal;
  }

  /** Right-hand side expression */
  public get rhs(): UIExpression {
    return this.rhsInternal;
  }

  public setLHS(value: UIExpression): void {
    assertNotDestroyed(this, "constraint", "UICustomConstraint.setLHS");
    this.lhsInternal = value.clone();
    this.applyExpression();
  }

  public setRHS(value: UIExpression): void {
    assertNotDestroyed(this, "constraint", "UICustomConstraint.setRHS");
    this.rhsInternal = value.clone();
    this.applyExpression();
  }

  /** Left-hand side minus right-hand side, constrained against 0 */
  protected override buildExpression(): UIExpression {
    return UIExpression.minus(this.lhsInternal, this.rhsInternal);
  }
}

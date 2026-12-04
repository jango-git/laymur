import type { UILayer } from "../layers/UILayer/UILayer.js";
import { assertNotDestroyed } from "../miscellaneous/asserts.js";
import type { UIExpression } from "../miscellaneous/UIExpression.js";
import { assertValidConstraintExpressions } from "./constraintAsserts.js";
import type { UISingleParameterConstraintOptions } from "./UISingleParameterConstraint/UISingleParameterConstraint.Internal.js";
import { UISingleParameterConstraint } from "./UISingleParameterConstraint/UISingleParameterConstraint.js";

/**
 * Constraint `lhs relation rhs` between arbitrary expressions. The constraint copies the
 * expressions, so later changes to them take effect only through `setLHS` and `setRHS`.
 */
export class UICustomConstraint extends UISingleParameterConstraint {
  protected override readonly constraint: number;
  private lhsInternal: UIExpression;
  private rhsInternal: UIExpression;

  /** @param layer Layer whose solver variables the expressions use */
  constructor(
    layer: UILayer,
    lhs: UIExpression,
    rhs: UIExpression,
    options: Partial<UISingleParameterConstraintOptions> = {},
  ) {
    super(
      assertValidConstraintExpressions(layer, [lhs, rhs], "UICustomConstraint.constructor"),
      options,
    );

    this.lhsInternal = lhs;
    this.rhsInternal = rhs;

    this.constraint = this.solverWrapper.createConstraint(
      this.lhsInternal,
      this.rhsInternal,
      this.relation,
      this.priority,
      this.enabled,
      this,
    );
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
    this.lhsInternal = value;
    this.solverWrapper.setConstraintLHS(this.constraint, this.lhsInternal);
  }

  public setRHS(value: UIExpression): void {
    assertNotDestroyed(this, "constraint", "UICustomConstraint.setRHS");
    this.rhsInternal = value;
    this.solverWrapper.setConstraintRHS(this.constraint, this.rhsInternal);
  }
}

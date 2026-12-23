import type { UISolverVariable } from "../wrappers/UISolverWrapper/UISolverWrapper.Internal.js";
import { assertValidNumber } from "./asserts.js";

/** Linear expression for constraint equations */
export class UIExpression {
  public constant: number;
  /**
   * Coefficient per variable
   * @internal
   */
  public readonly terms: Map<UISolverVariable, number>;

  /** @param terms Pairs of a solver variable and its coefficient */
  constructor(constant = 0, terms?: [UISolverVariable, number][]) {
    assertValidNumber(constant, "UIExpression.constructor.constant");
    this.constant = constant;
    this.terms = terms ? new Map(terms) : new Map();

    if (terms) {
      for (let i = 0; i < terms.length; i++) {
        assertValidNumber(terms[i][1], `UIExpression.constructor.terms[${i}][1]`);
      }
    }
  }

  /** New expression a + b */
  public static plus(a: UIExpression, b: UIExpression): UIExpression {
    const result = new UIExpression(a.constant + b.constant, Array.from(a.terms.entries()));
    for (const [variable, coefficient] of b.terms) {
      result.plus(variable, coefficient);
    }
    return result;
  }

  /** New expression a - b */
  public static minus(a: UIExpression, b: UIExpression): UIExpression {
    const result = new UIExpression(a.constant - b.constant, Array.from(a.terms.entries()));
    for (const [variable, coefficient] of b.terms) {
      result.minus(variable, coefficient);
    }
    return result;
  }

  /** Adds to the coefficient of the variable, in place */
  public plus(variable: UISolverVariable, coefficient: number): this {
    assertValidNumber(coefficient, "UIExpression.plus.coefficient");
    this.terms.set(variable, (this.terms.get(variable) ?? 0) + coefficient);
    return this;
  }

  public minus(variable: UISolverVariable, coefficient: number): this {
    return this.plus(variable, -coefficient);
  }

  /** Multiplies the constant and every coefficient, in place */
  public multiply(value: number): this {
    assertValidNumber(value, "UIExpression.multiply.value");
    this.constant *= value;
    for (const [variable, coefficient] of this.terms) {
      this.terms.set(variable, coefficient * value);
    }
    return this;
  }

  /** Divides the constant and every coefficient, in place. Throws on zero. */
  public divide(value: number): this {
    assertValidNumber(value, "UIExpression.divide.value");
    if (value === 0) {
      throw new Error("UIExpression.divide.value: cannot divide by zero");
    }
    return this.multiply(1 / value);
  }

  public hasTerm(variable: UISolverVariable): boolean {
    return this.terms.has(variable);
  }

  public copy(expression: UIExpression): this {
    this.constant = expression.constant;
    this.terms.clear();
    for (const [variable, coefficient] of expression.terms) {
      this.terms.set(variable, coefficient);
    }
    return this;
  }

  public clone(): UIExpression {
    return new UIExpression(this.constant, Array.from(this.terms.entries()));
  }
}

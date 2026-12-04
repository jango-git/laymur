import { assertValidNumber } from "./asserts.js";

/** Linear expression for constraint equations */
export class UIExpression {
  public constant: number;
  /** Coefficient per solver variable index */
  private readonly terms: Map<number, number>;

  /** @param terms Pairs of solver variable index and coefficient */
  constructor(constant = 0, terms?: [number, number][]) {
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
    for (const [variableIndex, coefficient] of b.terms) {
      result.plus(variableIndex, coefficient);
    }
    return result;
  }

  /** New expression a - b */
  public static minus(a: UIExpression, b: UIExpression): UIExpression {
    const result = new UIExpression(a.constant - b.constant, Array.from(a.terms.entries()));
    for (const [variableIndex, coefficient] of b.terms) {
      result.minus(variableIndex, coefficient);
    }
    return result;
  }

  /** Adds to the coefficient of the variable, in place */
  public plus(variableIndex: number, coefficient: number): this {
    assertValidNumber(coefficient, "UIExpression.plus.coefficient");
    this.terms.set(variableIndex, (this.terms.get(variableIndex) ?? 0) + coefficient);
    return this;
  }

  public minus(variableIndex: number, coefficient: number): this {
    return this.plus(variableIndex, -coefficient);
  }

  /** Multiplies the constant and every coefficient, in place */
  public multiply(value: number): this {
    assertValidNumber(value, "UIExpression.multiply.value");
    this.constant *= value;
    for (const [variableIndex, coefficient] of this.terms) {
      this.terms.set(variableIndex, coefficient * value);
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

  public hasTerm(variableIndex: number): boolean {
    return this.terms.has(variableIndex);
  }

  public copy(expression: UIExpression): this {
    this.constant = expression.constant;
    this.terms.clear();
    for (const [variableIndex, coefficient] of expression.terms) {
      this.terms.set(variableIndex, coefficient);
    }
    return this;
  }

  public clone(): UIExpression {
    return new UIExpression(this.constant, Array.from(this.terms.entries()));
  }

  /** @internal */
  public prepareTerms(): [number, number][] {
    return Array.from(this.terms.entries());
  }
}

import type { UIConstraint } from "../../constraints/UIConstraint.js";
import type { UIExpression } from "../../miscellaneous/UIExpression.js";
import type { UIPriority } from "../../miscellaneous/UIPriority.js";
import type { UIRelation } from "../../miscellaneous/UIRelation.js";
import type { UISolverGroup } from "./UISolverGroup.js";

/** Largest value taken as zero */
export const SOLVER_EPSILON = 1e-8;

export interface UISolverWrapperView {
  /** Bumped by every change to the variables or constraints, to compare with a value seen before */
  readonly version: number;
  createVariable(value: number, priority: UIPriority): UISolverVariable;
  removeVariable(variable: UISolverVariable): void;
  suggestVariableValue(variable: UISolverVariable, value: number): void;
  readVariableValue(variable: UISolverVariable): number;
  createConstraint(
    expression: UIExpression,
    relation: UIRelation,
    priority: UIPriority,
    enabled: boolean,
    owner: UIConstraint,
  ): ConstraintDescription;
  removeConstraint(constraint: ConstraintDescription): void;
  findOwners(variables: readonly UISolverVariable[]): Set<UIConstraint>;
  setConstraintExpression(constraint: ConstraintDescription, expression: UIExpression): void;
  setConstraintRelation(constraint: ConstraintDescription, relation: UIRelation): void;
  setConstraintPriority(constraint: ConstraintDescription, priority: UIPriority): void;
  setConstraintEnabled(constraint: ConstraintDescription, enabled: boolean): void;
  isConstraintApplied(constraint: ConstraintDescription): boolean;
}

/** Unknown of the layout, such as a position or a size of an element. Expressions refer to it. */
export interface UISolverVariable {
  /** Strength it keeps its own value with. A P0 variable always has it. */
  readonly priority: UIPriority;
  /**
   * Last suggested value
   * @internal
   */
  suggestedValue: number;
  /**
   * Value as of the last solving
   * @internal
   */
  value: number;
  /**
   * Whether the value follows from required equalities alone, as of the last plan
   * @internal
   */
  known: boolean;
  /**
   * Equality that gives the value of a known variable
   * @internal
   */
  step: ConstraintDescription | undefined;
  /**
   * Place of that equality among the steps of the plan
   * @internal
   */
  stepIndex: number;
  /**
   * Group that solves an unknown variable
   * @internal
   */
  group: UISolverGroup | undefined;
  /**
   * Place in the group
   * @internal
   */
  groupIndex: number;
  /**
   * Constraints with the variable in the expression, disabled ones included
   * @internal
   */
  readonly constraints: Set<ConstraintDescription>;
}

export interface ConstraintTerm {
  readonly variable: UISolverVariable;
  /** Never zero */
  readonly coefficient: number;
}

/** Required constraint left out of the layout */
export interface UIConstraintConflict {
  readonly constraint: UIConstraint;
  /** Earlier constraints it cannot hold together with. None if it cannot hold by itself. */
  readonly opponents: readonly UIConstraint[];
}

/** Constraint in the form `terms + constant relation 0` */
export interface ConstraintDescription {
  /** Place in the order of creation */
  readonly index: number;
  /** Variable the constraint gives as a step of the plan */
  result: UISolverVariable | undefined;
  /** Group that solves the constraint, or keeps it without effect while it is disabled */
  group: UISolverGroup | undefined;
  /** Place in the group */
  groupIndex: number;
  /** Variables of the expression, those with a zero coefficient included */
  variables: readonly UISolverVariable[];
  terms: readonly ConstraintTerm[];
  constant: number;
  priority: UIPriority;
  relation: UIRelation;
  enabled: boolean;
  /** Whether it is enabled and not rejected */
  active: boolean;
  /**
   * Of a rejected constraint, the earlier ones it cannot hold together with. It is tried again once
   * any of them changes.
   */
  conflict: readonly ConstraintDescription[] | undefined;
  /** Constraint that created it, named when it is rejected */
  readonly owner: UIConstraint;
}

import type { Constraint, Variable } from "@lume/kiwi";

import type { UIConstraint } from "../../constraints/UIConstraint.js";
import type { UIExpression } from "../../miscellaneous/UIExpression.js";
import type { UIPriority } from "../../miscellaneous/UIPriority.js";
import type { UIRelation } from "../../miscellaneous/UIRelation.js";

export interface UISolverWrapperView {
  /** Bumped by every change to the variables or constraints, to compare with a value seen before */
  readonly version: number;
  createVariable(value: number, priority: UIPriority): number;
  removeVariable(index: number): void;
  hasVariable(index: number): boolean;
  suggestVariableValue(index: number, value: number): void;
  setVariablePriority(index: number, priority: UIPriority): void;
  readVariableValue(index: number): number;
  createConstraint(
    lhs: UIExpression,
    rhs: UIExpression,
    relation: UIRelation,
    priority: UIPriority,
    enabled: boolean,
    owner: UIConstraint,
  ): number;
  removeConstraint(index: number): void;
  isConstraintUsingVariable(constraintIndex: number, variableIndex: number): boolean;
  setConstraintLHS(index: number, lhs: UIExpression): void;
  setConstraintRHS(index: number, rhs: UIExpression): void;
  setConstraintRelation(index: number, relation: UIRelation): void;
  setConstraintPriority(index: number, priority: UIPriority): void;
  setConstraintEnabled(index: number, enabled: boolean): void;
  isConstraintApplied(index: number): boolean;
}

export interface VariableDescription {
  variable: Variable;
  priority: UIPriority;
  /** Last suggested value */
  value: number;
  /** Required constraint holding the value of a P0 variable */
  constraint?: Constraint;
}

export interface ConstraintDescription {
  constraint: Constraint;
  lhs: UIExpression;
  rhs: UIExpression;
  priority: UIPriority;
  relation: UIRelation;
  enabled: boolean;
  /** Constraint that created it, named when it is rejected */
  owner: UIConstraint;
}

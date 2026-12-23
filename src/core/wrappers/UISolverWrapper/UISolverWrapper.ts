import type { UIConstraint } from "../../constraints/UIConstraint.js";
import type { UIExpression } from "../../miscellaneous/UIExpression.js";
import { UIPriority } from "../../miscellaneous/UIPriority.js";
import type { UIRelation } from "../../miscellaneous/UIRelation.js";
import { UISolverPlan } from "./UISolverPlan.js";
import type {
  ConstraintDescription,
  ConstraintTerm,
  UIConstraintConflict,
  UISolverVariable,
  UISolverWrapperView,
} from "./UISolverWrapper.Internal.js";
import { SOLVER_EPSILON } from "./UISolverWrapper.Internal.js";

/** With more than one of so many constraints changed the plan is made anew instead of updated */
const REPLAN_SHARE = 8;

/**
 * Variables and constraints of a layer:
 * - a P0 variable holds its value, any other one keeps it as far as the constraints let it;
 * - values are solved on read, once after any change;
 * - a change of a constraint has only what follows from it planned and solved again, see
 *   UISolverPlan;
 * - a required constraint that conflicts with earlier ones is left out and reported, and is tried
 *   again once anything of that conflict changes.
 */
export class UISolverWrapper implements UISolverWrapperView {
  private versionInternal = 0;

  private readonly variables = new Set<UISolverVariable>();
  private readonly constraints = new Set<ConstraintDescription>();
  private lastConstraintIndex = 0;

  /** Undefined when the order of solving has to be planned from scratch */
  private plan: UISolverPlan | undefined;
  private recalculationRequired = false;
  /** Constraints the plan has to be updated for */
  private readonly changed = new Set<ConstraintDescription>();

  /** Enabled constraints left out of the plan, see isConstraintApplied */
  private readonly rejected = new Set<ConstraintDescription>();
  /** Those of them reported already */
  private reported = new Set<ConstraintDescription>();

  /**
   * @param onConstraintsRejected Called after solving with the conflicts it newly found. The layout
   *   is solved by then, so it may throw.
   */
  constructor(
    private readonly onConstraintsRejected: (conflicts: readonly UIConstraintConflict[]) => void,
  ) {}

  /** Bumped by every change to the variables or constraints, to compare with a value seen before */
  public get version(): number {
    return this.versionInternal;
  }

  /** A P0 variable is held at its value, any other one the constraints may move */
  public createVariable(value: number, priority: UIPriority): UISolverVariable {
    const variable: UISolverVariable = {
      priority,
      suggestedValue: value,
      value,
      known: priority === UIPriority.P0,
      step: undefined,
      stepIndex: 0,
      group: undefined,
      groupIndex: 0,
      constraints: new Set(),
    };
    this.variables.add(variable);
    this.versionInternal++;
    return variable;
  }

  /** @throws If the variable does not exist or a constraint uses it */
  public removeVariable(variable: UISolverVariable): void {
    this.assertVariable(variable, "removeVariable.variable");
    if (variable.constraints.size > 0) {
      throw new Error(
        "UISolverWrapper.removeVariable.variable: a constraint uses the variable; destroy the constraint first",
      );
    }
    this.variables.delete(variable);
    this.versionInternal++;
  }

  /**
   * Does nothing if the value is the same. The value of a variable that required constraints
   * determine is kept for when they no longer do.
   * @throws If the variable does not exist
   */
  public suggestVariableValue(variable: UISolverVariable, value: number): void {
    this.assertVariable(variable, "suggestVariableValue.variable");
    if (variable.suggestedValue === value) {
      return;
    }
    variable.suggestedValue = value;

    const held = variable.priority === UIPriority.P0;
    if (variable.known && !held) {
      /* Moves nothing, unless a change not solved yet leaves the variable undetermined */
      if (this.changed.size > 0) {
        this.versionInternal++;
      }
      return;
    }
    variable.value = value;
    if (held) {
      this.plan?.invalidate();
      this.rejected.forEach((constraint) => {
        this.retry(constraint);
      });
    } else {
      this.plan?.invalidateVariable(variable);
    }
    this.requireSolving();
  }

  /**
   * Solves first if anything changed, unless no constraint uses the variable
   * @throws If the variable does not exist
   */
  public readVariableValue(variable: UISolverVariable): number {
    this.assertVariable(variable, "readVariableValue.variable");
    if (variable.constraints.size === 0) {
      return variable.suggestedValue;
    }
    this.ensureSolved();
    return variable.value;
  }

  /**
   * Whether the solver applies a constraint, that is, it is enabled and not rejected. A required
   * constraint that conflicts with other required ones is rejected, the later created of them.
   * @throws If the constraint does not exist
   */
  public isConstraintApplied(constraint: ConstraintDescription): boolean {
    this.assertConstraint(constraint, "isConstraintApplied.constraint");
    this.ensureSolved();
    return constraint.active;
  }

  /**
   * @param owner Constraint the solver constraint belongs to, named when it is rejected
   * @throws If a variable of the expression does not exist
   */
  public createConstraint(
    expression: UIExpression,
    relation: UIRelation,
    priority: UIPriority,
    enabled: boolean,
    owner: UIConstraint,
  ): ConstraintDescription {
    const constraint: ConstraintDescription = {
      index: this.lastConstraintIndex++,
      result: undefined,
      group: undefined,
      groupIndex: 0,
      variables: [],
      terms: [],
      constant: 0,
      priority,
      relation,
      enabled,
      active: enabled,
      conflict: undefined,
      owner,
    };
    this.applyExpression(constraint, expression);

    this.constraints.add(constraint);
    if (enabled) {
      this.invalidate(constraint);
    }
    return constraint;
  }

  /** @throws If the constraint does not exist */
  public removeConstraint(constraint: ConstraintDescription): void {
    this.assertConstraint(constraint, "removeConstraint.constraint");
    for (const variable of constraint.variables) {
      variable.constraints.delete(constraint);
    }
    this.constraints.delete(constraint);
    this.retryConflictsWith(constraint);
    if (constraint.active || constraint.group !== undefined) {
      constraint.active = false;
      this.invalidate(constraint, this.plan?.remove(constraint));
    }
  }

  /** @returns Owners of the constraints that use any of the variables */
  public findOwners(variables: readonly UISolverVariable[]): Set<UIConstraint> {
    const owners = new Set<UIConstraint>();
    for (const variable of variables) {
      for (const { owner } of variable.constraints) {
        owners.add(owner);
      }
    }
    return owners;
  }

  /** @throws If the constraint does not exist */
  public setConstraintExpression(
    constraint: ConstraintDescription,
    expression: UIExpression,
  ): void {
    this.assertConstraint(constraint, "setConstraintExpression.constraint");
    const previous = constraint.terms;
    this.applyExpression(constraint, expression);
    if (!constraint.enabled && constraint.group === undefined) {
      return;
    }
    this.retryConflictsWith(constraint);
    const { terms } = constraint;
    if (
      terms.length !== previous.length ||
      terms.some(({ variable }, i) => variable !== previous[i].variable)
    ) {
      this.invalidate(constraint);
      return;
    }
    this.plan?.invalidateConstraint(constraint);
    this.requireSolving();
  }

  /** @throws If the constraint does not exist */
  public setConstraintRelation(constraint: ConstraintDescription, relation: UIRelation): void {
    this.assertConstraint(constraint, "setConstraintRelation.constraint");
    if (constraint.relation !== relation) {
      constraint.relation = relation;
      this.retryConflictsWith(constraint);
      if (constraint.active) {
        this.reweigh(constraint);
      }
    }
  }

  /** @throws If the constraint does not exist */
  public setConstraintPriority(constraint: ConstraintDescription, priority: UIPriority): void {
    this.assertConstraint(constraint, "setConstraintPriority.constraint");
    if (constraint.priority !== priority) {
      constraint.priority = priority;
      this.retryConflictsWith(constraint);
      if (constraint.active) {
        this.reweigh(constraint);
      }
    }
  }

  /** @throws If the constraint does not exist */
  public setConstraintEnabled(constraint: ConstraintDescription, enabled: boolean): void {
    this.assertConstraint(constraint, "setConstraintEnabled.constraint");
    if (constraint.enabled !== enabled) {
      constraint.enabled = enabled;
      this.retryConflictsWith(constraint);
      constraint.active = enabled;
      this.reweigh(constraint);
    }
  }

  private assertVariable(variable: UISolverVariable, subject: string): void {
    if (!this.variables.has(variable)) {
      throw new Error(
        `UISolverWrapper.${subject}: the variable does not exist in the layer; its element may be destroyed or belong to another layer`,
      );
    }
  }

  private assertConstraint(constraint: ConstraintDescription, subject: string): void {
    if (!this.constraints.has(constraint)) {
      throw new Error(
        `UISolverWrapper.${subject}: the constraint does not exist in the layer; it may be destroyed`,
      );
    }
  }

  /** @throws If a variable of the expression does not exist */
  private applyExpression(constraint: ConstraintDescription, expression: UIExpression): void {
    const variables: UISolverVariable[] = [];
    const terms: ConstraintTerm[] = [];
    for (const [variable, coefficient] of expression.terms) {
      this.assertVariable(variable, "applyExpression.expression");
      variables.push(variable);
      if (Math.abs(coefficient) > SOLVER_EPSILON) {
        terms.push({ variable, coefficient });
      }
    }
    for (const variable of constraint.variables) {
      if (!variables.includes(variable)) {
        variable.constraints.delete(constraint);
      }
    }
    for (const variable of variables) {
      variable.constraints.add(constraint);
    }
    constraint.variables = variables;
    constraint.terms = terms;
    constraint.constant = expression.constant;
  }

  /** @param planned Whether the plan already follows the change of the constraint */
  private invalidate(constraint: ConstraintDescription, planned = false): void {
    if (this.plan !== undefined && !planned) {
      this.changed.add(constraint);
      if (this.changed.size * REPLAN_SHARE > this.constraints.size) {
        this.plan = undefined;
      }
    }
    this.requireSolving();
  }

  /** Applies a new priority, relation or enabled state of the constraint */
  private reweigh(constraint: ConstraintDescription): void {
    this.invalidate(constraint, this.plan?.reweigh(constraint));
  }

  /** Applies again the rejected constraints a change of the given one can let in, itself included */
  private retryConflictsWith(changed: ConstraintDescription): void {
    for (const constraint of this.rejected) {
      if (constraint === changed || constraint.conflict?.includes(changed) === true) {
        this.retry(constraint);
      }
    }
  }

  /** Applies a rejected constraint again */
  private retry(constraint: ConstraintDescription): void {
    this.rejected.delete(constraint);
    constraint.conflict = undefined;
    constraint.active = constraint.enabled;
    this.reweigh(constraint);
  }

  /** Leaves out the latest of required constraints that conflict */
  private reject(conflict: readonly ConstraintDescription[]): void {
    const latest = conflict.reduce((a, b) => (b.index > a.index ? b : a));
    this.retryConflictsWith(latest);
    latest.active = false;
    latest.conflict = conflict.filter((constraint) => constraint !== latest);
    this.rejected.add(latest);
    this.reweigh(latest);
  }

  /** Has the layout solved on the next read */
  private requireSolving(): void {
    this.recalculationRequired = true;
    this.versionInternal++;
  }

  /** Solves the layout if anything changed, leaving out the constraints that conflict */
  private ensureSolved(): void {
    if (!this.recalculationRequired) {
      return;
    }
    for (let conflict = this.solve(); conflict !== undefined; conflict = this.solve()) {
      this.reject(conflict);
    }
    this.recalculationRequired = false;
    this.reportRejected();
  }

  /** Reports the constraints rejected since the last report */
  private reportRejected(): void {
    const { reported } = this;
    if (this.rejected.size === 0 && reported.size === 0) {
      return;
    }
    this.reported = new Set(this.rejected);
    const conflicts = [...this.rejected]
      .filter((constraint) => !reported.has(constraint))
      .sort((a, b) => a.index - b.index)
      .map(({ owner, conflict = [] }) => ({
        constraint: owner,
        opponents: conflict.map((opponent) => opponent.owner),
      }));
    if (conflicts.length > 0) {
      this.onConstraintsRejected(conflicts);
    }
  }

  /** @returns Required constraints that conflict, if any */
  private solve(): ConstraintDescription[] | undefined {
    if (this.plan === undefined) {
      this.changed.clear();
      this.plan = new UISolverPlan(this.variables, this.constraints);
    } else if (this.changed.size > 0) {
      this.plan.update(this.changed);
      this.changed.clear();
    }
    return this.plan.solve();
  }
}

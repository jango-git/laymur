import { Constraint, Expression, Solver, Variable } from "@lume/kiwi";

import type { UIConstraint } from "../../constraints/UIConstraint.js";
import { UIExpression } from "../../miscellaneous/UIExpression.js";
import { convertPriority, UIPriority } from "../../miscellaneous/UIPriority.js";
import { convertRelation, UIRelation } from "../../miscellaneous/UIRelation.js";
import type {
  ConstraintDescription,
  UISolverWrapperView,
  VariableDescription,
} from "./UISolverWrapper.Internal.js";

/**
 * Kiwi (Cassowary) solver behind index handles for variables and constraints:
 * - a P0 variable is held by a required equality constraint, any other one is an edit variable;
 * - constraints are changed, enabled and disabled in place;
 * - when kiwi throws on a change, the solver is dropped and rebuilt on the next read, and the
 *   rebuild skips and reports the constraints that conflict with required ones;
 * - values are solved on read, once after any change.
 */
export class UISolverWrapper implements UISolverWrapperView {
  private versionInternal = 0;

  /** Undefined when the solver has to be rebuilt */
  private solver? = new Solver();
  private recalculationRequired = false;

  private readonly variables = new Map<number, VariableDescription>();
  private lastVariableIndex = 0;

  private readonly constraints = new Map<number, ConstraintDescription>();
  private lastConstraintIndex = 0;

  /** Enabled constraints the last rebuild could not add, see isConstraintApplied */
  private readonly rejectedConstraints = new Set<number>();
  /**
   * Bumped by the changes that can resolve a conflict of required constraints: any change of a
   * constraint and of a required variable. Suggested values of other variables are not required
   * and cannot.
   */
  private structureVersion = 0;
  /** Structure version as of the last rebuild */
  private rebuiltStructureVersion = -1;

  /**
   * @param onConstraintsRejected Called after a rebuild with the constraints it newly found in
   *   conflict with required constraints. The solver is complete by then, so it may throw.
   */
  constructor(
    private readonly onConstraintsRejected: (constraints: readonly UIConstraint[]) => void,
  ) {}

  /** Bumped by every change to the variables or constraints, to compare with a value seen before */
  public get version(): number {
    return this.versionInternal;
  }

  /**
   * A P0 variable is held at its value by a required equality constraint, any other one is an
   * edit variable the solver may move
   * @returns Index of the variable
   */
  public createVariable(value: number, priority: UIPriority): number {
    const index = this.lastVariableIndex++;
    const variable = new Variable();

    if (priority === UIPriority.P0) {
      const description: VariableDescription = { variable, priority, value };
      this.variables.set(index, description);

      description.constraint = this.buildConstraint(
        new UIExpression(0, [[index, 1]]),
        new UIExpression(value),
        UIRelation.EQUAL,
        priority,
      );
      try {
        this.solver?.addConstraint(description.constraint);
      } catch {
        this.solver = undefined;
      }
    } else {
      this.variables.set(index, { variable, priority, value });

      try {
        this.solver?.addEditVariable(variable, convertPriority(priority));
        this.solver?.suggestValue(variable, value);
      } catch {
        this.solver = undefined;
      }
    }

    this.recalculationRequired = true;
    this.structureVersion++;
    this.versionInternal++;
    return index;
  }

  /** @throws If the variable does not exist or a constraint uses it */
  public removeVariable(index: number): void {
    const description = this.variables.get(index);
    if (description === undefined) {
      throw new Error(
        `UISolverWrapper.removeVariable.index: variable ${index} does not exist; its element may be destroyed`,
      );
    }

    for (const [cIndex, cDescription] of this.constraints) {
      if (cDescription.lhs.hasTerm(index) || cDescription.rhs.hasTerm(index)) {
        throw new Error(
          `UISolverWrapper.removeVariable.index: variable ${index} is used in constraint ${cIndex}; destroy the constraint first`,
        );
      }
    }

    try {
      description.constraint
        ? this.solver?.removeConstraint(description.constraint)
        : this.solver?.removeEditVariable(description.variable);
    } catch {
      this.solver = undefined;
    }

    this.variables.delete(index);
    this.recalculationRequired = true;
    this.structureVersion++;
    this.versionInternal++;
  }

  public hasVariable(index: number): boolean {
    return this.variables.has(index);
  }

  /**
   * Rebuilds the required constraint of a P0 variable, and suggests the value to the solver for
   * any other one. Does nothing if the value is the same.
   * @throws If the variable does not exist
   */
  public suggestVariableValue(index: number, value: number): void {
    const description = this.variables.get(index);
    if (description === undefined) {
      throw new Error(
        `UISolverWrapper.suggestVariableValue.index: variable ${index} does not exist; its element may be destroyed`,
      );
    }

    if (description.value !== value) {
      description.value = value;

      if (description.constraint) {
        description.constraint = this.rebuildConstraint(
          description.constraint,
          new UIExpression().plus(index, 1),
          new UIExpression(description.value),
          UIRelation.EQUAL,
          description.priority,
        );
      } else {
        this.solver?.suggestValue(description.variable, value);
      }

      this.recalculationRequired = true;
      if (description.constraint) {
        this.structureVersion++;
      }
      this.versionInternal++;
    }
  }

  /**
   * Switching to or from P0 moves the variable between a required constraint and an edit variable
   * @throws If the variable does not exist
   */
  public setVariablePriority(index: number, priority: UIPriority): void {
    const description = this.variables.get(index);
    if (description === undefined) {
      throw new Error(
        `UISolverWrapper.setVariablePriority.index: variable ${index} does not exist; its element may be destroyed`,
      );
    }

    if (priority !== description.priority) {
      description.priority = priority;

      if (description.priority === UIPriority.P0) {
        try {
          if (this.solver?.hasEditVariable(description.variable) === true) {
            this.solver.removeEditVariable(description.variable);
          }
        } catch {
          this.solver = undefined;
        }

        const lhs = new UIExpression().plus(index, 1);
        const rhs = new UIExpression(description.value);

        description.constraint = this.buildConstraint(
          lhs,
          rhs,
          UIRelation.EQUAL,
          description.priority,
        );

        try {
          this.solver?.addConstraint(description.constraint);
        } catch {
          this.solver = undefined;
        }
      } else {
        if (description.constraint) {
          try {
            this.solver?.removeConstraint(description.constraint);
          } catch {
            this.solver = undefined;
          }
        }

        description.constraint = undefined;
        this.rebuildVariable(index, description);
      }

      this.recalculationRequired = true;
      this.structureVersion++;
      this.versionInternal++;
    }
  }

  /**
   * Solves first if anything changed, rebuilding a dropped solver
   * @throws If the variable does not exist
   */
  public readVariableValue(index: number): number {
    const description = this.variables.get(index);
    if (description === undefined) {
      throw new Error(
        `UISolverWrapper.readVariableValue.index: variable ${index} does not exist; its element may be destroyed`,
      );
    }

    this.ensureSolved();
    return description.variable.value();
  }

  /**
   * Whether the solver applies a constraint, that is, it is enabled and not rejected. A required
   * constraint that conflicts with other required ones is rejected, the later created of them.
   * Rejected constraints are tried again after any change of a constraint or a required variable.
   * @throws If the constraint does not exist
   */
  public isConstraintApplied(index: number): boolean {
    const description = this.constraints.get(index);
    if (description === undefined) {
      throw new Error(
        `UISolverWrapper.isConstraintApplied.index: constraint ${index} does not exist; it may be destroyed`,
      );
    }
    this.ensureSolved();
    return description.enabled && !this.rejectedConstraints.has(index);
  }

  /**
   * @param owner Constraint the solver constraint belongs to, named when it is rejected
   * @returns Index of the constraint
   */
  public createConstraint(
    lhs: UIExpression,
    rhs: UIExpression,
    relation: UIRelation,
    priority: UIPriority,
    enabled: boolean,
    owner: UIConstraint,
  ): number {
    const index = this.lastConstraintIndex++;
    const constraint = this.buildConstraint(lhs, rhs, relation, priority);
    this.constraints.set(index, {
      constraint,
      lhs: lhs.clone(),
      rhs: rhs.clone(),
      priority,
      relation,
      enabled,
      owner,
    });
    if (enabled) {
      try {
        this.solver?.addConstraint(constraint);
      } catch {
        this.solver = undefined;
      }
      this.recalculationRequired = true;
      this.structureVersion++;
      this.versionInternal++;
    }
    return index;
  }

  /** @throws If the constraint does not exist */
  public removeConstraint(index: number): void {
    const description = this.constraints.get(index);
    if (description === undefined) {
      throw new Error(
        `UISolverWrapper.removeConstraint.index: constraint ${index} does not exist; it may be destroyed`,
      );
    }

    if (description.enabled && !this.rejectedConstraints.has(index)) {
      try {
        this.solver?.removeConstraint(description.constraint);
      } catch {
        this.solver = undefined;
      }
    }

    this.constraints.delete(index);
    this.rejectedConstraints.delete(index);
    this.recalculationRequired = true;
    this.structureVersion++;
    this.versionInternal++;
  }

  /** @throws If the constraint does not exist */
  public isConstraintUsingVariable(constraintIndex: number, variableIndex: number): boolean {
    const description = this.constraints.get(constraintIndex);
    if (description === undefined) {
      throw new Error(
        `UISolverWrapper.isConstraintUsingVariable.constraintIndex: constraint ${constraintIndex} does not exist; it may be destroyed`,
      );
    }
    return description.lhs.hasTerm(variableIndex) || description.rhs.hasTerm(variableIndex);
  }

  /** @throws If the constraint does not exist */
  public setConstraintLHS(index: number, lhs: UIExpression): void {
    const description = this.constraints.get(index);
    if (description === undefined) {
      throw new Error(
        `UISolverWrapper.setConstraintLHS.index: constraint ${index} does not exist; it may be destroyed`,
      );
    }

    description.lhs.copy(lhs);
    this.rebuildConstraintByDescription(description);
    this.recalculationRequired = true;
    this.structureVersion++;
    this.versionInternal++;
  }

  /** @throws If the constraint does not exist */
  public setConstraintRHS(index: number, rhs: UIExpression): void {
    const description = this.constraints.get(index);
    if (description === undefined) {
      throw new Error(
        `UISolverWrapper.setConstraintRHS.index: constraint ${index} does not exist; it may be destroyed`,
      );
    }

    description.rhs.copy(rhs);
    this.rebuildConstraintByDescription(description);
    this.recalculationRequired = true;
    this.structureVersion++;
    this.versionInternal++;
  }

  /** @throws If the constraint does not exist */
  public setConstraintRelation(index: number, relation: UIRelation): void {
    const description = this.constraints.get(index);
    if (description === undefined) {
      throw new Error(
        `UISolverWrapper.setConstraintRelation.index: constraint ${index} does not exist; it may be destroyed`,
      );
    }

    if (description.relation !== relation) {
      description.relation = relation;
      this.rebuildConstraintByDescription(description);
      this.recalculationRequired = true;
      this.structureVersion++;
      this.versionInternal++;
    }
  }

  /** @throws If the constraint does not exist */
  public setConstraintPriority(index: number, priority: UIPriority): void {
    const description = this.constraints.get(index);
    if (description === undefined) {
      throw new Error(
        `UISolverWrapper.setConstraintPriority.index: constraint ${index} does not exist; it may be destroyed`,
      );
    }

    if (description.priority !== priority) {
      description.priority = priority;
      this.rebuildConstraintByDescription(description);
      this.recalculationRequired = true;
      this.structureVersion++;
      this.versionInternal++;
    }
  }

  /** @throws If the constraint does not exist */
  public setConstraintEnabled(index: number, enabled: boolean): void {
    const description = this.constraints.get(index);
    if (description === undefined) {
      throw new Error(
        `UISolverWrapper.setConstraintEnabled.index: constraint ${index} does not exist; it may be destroyed`,
      );
    }

    if (enabled !== description.enabled) {
      description.enabled = enabled;
      try {
        description.enabled
          ? this.solver?.addConstraint(description.constraint)
          : this.solver?.removeConstraint(description.constraint);
      } catch {
        this.solver = undefined;
      }
      this.recalculationRequired = true;
      this.structureVersion++;
      this.versionInternal++;
    }
  }

  /**
   * Adds a variable again as an edit variable with its priority and value, and rebuilds the
   * constraints that use it
   */
  private rebuildVariable(index: number, description: VariableDescription): void {
    const dependConstraints: ConstraintDescription[] = [];

    for (const cDescription of this.constraints.values()) {
      if (cDescription.lhs.hasTerm(index) || cDescription.rhs.hasTerm(index)) {
        try {
          this.solver?.removeConstraint(cDescription.constraint);
        } catch {
          this.solver = undefined;
        }
        dependConstraints.push(cDescription);
      }
    }

    /* A variable that was required (P0) has no edit variable yet */
    try {
      if (this.solver?.hasEditVariable(description.variable) === true) {
        this.solver.removeEditVariable(description.variable);
      }
      this.solver?.addEditVariable(description.variable, convertPriority(description.priority));
      this.solver?.suggestValue(description.variable, description.value);
    } catch {
      this.solver = undefined;
    }

    for (const cDescription of dependConstraints) {
      cDescription.constraint = this.buildConstraint(
        cDescription.lhs,
        cDescription.rhs,
        cDescription.relation,
        cDescription.priority,
      );
    }

    for (const cDescription of dependConstraints) {
      try {
        this.solver?.addConstraint(cDescription.constraint);
      } catch {
        this.solver = undefined;
        break;
      }
    }
  }

  /** Rebuilds the kiwi constraint of a description. Only an enabled one is swapped in the solver. */
  private rebuildConstraintByDescription(description: ConstraintDescription): void {
    description.constraint = description.enabled
      ? this.rebuildConstraint(
          description.constraint,
          description.lhs,
          description.rhs,
          description.relation,
          description.priority,
        )
      : this.buildConstraint(
          description.lhs,
          description.rhs,
          description.relation,
          description.priority,
        );
  }

  /** Replaces a constraint in the solver with one built anew */
  private rebuildConstraint(
    oldConstraint: Constraint,
    lhs: UIExpression,
    rhs: UIExpression,
    relation: UIRelation,
    priority: UIPriority,
  ): Constraint {
    try {
      this.solver?.removeConstraint(oldConstraint);
    } catch {
      this.solver = undefined;
    }

    const constraint = this.buildConstraint(lhs, rhs, relation, priority);

    try {
      this.solver?.addConstraint(constraint);
    } catch {
      this.solver = undefined;
    }

    return constraint;
  }

  private buildConstraint(
    lhs: UIExpression,
    rhs: UIExpression,
    relation: UIRelation,
    priority: UIPriority,
  ): Constraint {
    return new Constraint(
      this.convertExpression(lhs),
      convertRelation(relation),
      this.convertExpression(rhs),
      convertPriority(priority),
    );
  }

  /** @throws If a variable of the expression does not exist */
  private convertExpression(expression: UIExpression): Expression {
    return new Expression(
      ...expression.prepareTerms().map(([variableIndex, coefficient]): [number, Variable] => {
        const description = this.variables.get(variableIndex);
        if (description === undefined) {
          throw new Error(
            `UISolverWrapper.convertExpression.expression: variable ${variableIndex} does not exist; its element may be destroyed`,
          );
        }
        return [coefficient, description.variable];
      }),
      expression.constant,
    );
  }

  /**
   * Brings the solver up to date. Rebuilds it when it was dropped, or when rejected constraints
   * exist and the structure changed since the last rebuild, so that they are tried again. Then
   * recalculates the variables.
   */
  private ensureSolved(): void {
    if (
      this.solver === undefined ||
      (this.rejectedConstraints.size > 0 && this.rebuiltStructureVersion !== this.structureVersion)
    ) {
      this.solver = undefined;
      this.rebuildSolver();
    }

    if (this.recalculationRequired) {
      this.solver?.updateVariables();
      this.recalculationRequired = false;
    }
  }

  /**
   * The solver is normally dropped because kiwi rejected a constraint, and that constraint is
   * still registered here. Each constraint kiwi refuses on replay is recorded as rejected and
   * skipped, and the rest are added in order of creation. The fresh solver is published once the
   * replay is complete, then the newly rejected constraints are reported.
   */
  private rebuildSolver(): void {
    if (this.solver) {
      throw new Error("UISolverWrapper.rebuildSolver: solver already exists");
    }

    const solver = new Solver();

    for (const description of this.variables.values()) {
      if (description.constraint) {
        solver.addConstraint(description.constraint);
      } else {
        solver.addEditVariable(description.variable, convertPriority(description.priority));
        solver.suggestValue(description.variable, description.value);
      }
    }

    const newlyRejected: UIConstraint[] = [];
    for (const [index, description] of this.constraints) {
      if (!description.enabled) {
        this.rejectedConstraints.delete(index);
        continue;
      }
      try {
        solver.addConstraint(description.constraint);
        this.rejectedConstraints.delete(index);
      } catch {
        if (!this.rejectedConstraints.has(index)) {
          this.rejectedConstraints.add(index);
          newlyRejected.push(description.owner);
        }
      }
    }

    this.solver = solver;
    this.recalculationRequired = true;
    this.versionInternal++;
    this.rebuiltStructureVersion = this.structureVersion;

    if (newlyRejected.length > 0) {
      this.onConstraintsRejected(newlyRejected);
    }
  }
}

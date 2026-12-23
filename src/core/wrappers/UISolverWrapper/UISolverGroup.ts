import { UIPriority } from "../../miscellaneous/UIPriority.js";
import { UIRelation } from "../../miscellaneous/UIRelation.js";
import { UISimplex } from "./UISimplex.js";
import type {
  ConstraintDescription,
  ConstraintTerm,
  UISolverVariable,
} from "./UISolverWrapper.Internal.js";

/** Price of a deviation by priority */
const WEIGHTS: Record<UIPriority, number> = {
  [UIPriority.P0]: Infinity,
  [UIPriority.P1]: 1e8,
  [UIPriority.P2]: 1e7,
  [UIPriority.P3]: 1e5,
  [UIPriority.P4]: 1e4,
  [UIPriority.P5]: 100,
  [UIPriority.P6]: 10,
  [UIPriority.P7]: 1,
};

/**
 * Constraints that share unknown variables. The unknown variables keep their suggested values as
 * far as the constraints let them.
 */
export class UISolverGroup {
  private simplex: UISimplex | undefined;
  /** Whether constraints were added or reweighed since the last solving */
  private changed = false;
  /** Constraints without effect, taken out once the simplex is made anew */
  private readonly removed = new Set<ConstraintDescription>();
  /** What may differ from the values the simplex holds */
  private readonly outdatedVariables = new Set<UISolverVariable>();
  private readonly outdatedConstraints = new Set<ConstraintDescription>();
  /** Terms, values of rows and suggested values the simplex holds */
  private readonly appliedTerms: (readonly ConstraintTerm[])[] = [];
  private readonly appliedConstants: number[] = [];
  private readonly appliedValues: number[] = [];

  /**
   * @param variables Unknown variables of the constraints
   * @param constraints Constraints in order of creation
   */
  constructor(
    public readonly variables: readonly UISolverVariable[],
    public constraints: ConstraintDescription[],
  ) {
    variables.forEach((variable, i) => {
      variable.groupIndex = i;
    });
    constraints.forEach((constraint, i) => {
      constraint.groupIndex = i;
    });
  }

  /** Adds a constraint of the variables of the group and of known ones */
  public add(constraint: ConstraintDescription): void {
    constraint.groupIndex = this.constraints.push(constraint) - 1;
    if (this.simplex !== undefined) {
      this.addRow(this.simplex, constraint);
      this.changed = true;
    }
  }

  /**
   * Leaves a removed constraint without effect
   * @returns False if the group holds too many of those and has to be made anew
   */
  public remove(constraint: ConstraintDescription): boolean {
    this.removed.add(constraint);
    if (this.removed.size * 2 > this.constraints.length) {
      return false;
    }
    this.reweigh(constraint);
    return true;
  }

  /** Takes over the priority, the relation and the enabled state of a constraint */
  public reweigh(constraint: ConstraintDescription): void {
    this.simplex?.setWeights(
      this.variables.length + constraint.groupIndex,
      ...getWeights(constraint),
    );
    this.changed = true;
  }

  /** Has the suggested value of a variable compared on the next solving */
  public invalidateVariable(variable: UISolverVariable): void {
    this.outdatedVariables.add(variable);
  }

  /** Has the numbers of a constraint and its known variables compared on the next solving */
  public invalidateConstraint(constraint: ConstraintDescription): void {
    this.outdatedConstraints.add(constraint);
  }

  /**
   * Writes the values of the unknown variables. The known ones have to be solved by then.
   * @param all Whether to compare every number, not only the invalidated ones
   * @returns False if required constraints conflict
   */
  public solve(all: boolean): boolean {
    const { variables } = this;
    const outdatedVariables = all ? variables : this.outdatedVariables;
    const outdatedConstraints = all ? this.constraints : this.outdatedConstraints;
    let changed = true;
    if (this.simplex === undefined || this.updateTerms(outdatedConstraints)) {
      this.simplex = this.buildSimplex();
    } else {
      changed = this.shift(this.simplex, outdatedVariables, outdatedConstraints) || this.changed;
    }
    this.outdatedVariables.clear();
    this.outdatedConstraints.clear();
    if (changed && !this.simplex.solve()) {
      this.changed = true;
      return false;
    }
    this.changed = false;
    for (let i = 0; i < variables.length; i++) {
      variables[i].value = variables[i].suggestedValue + this.simplex.getDeviation(i);
    }
    return true;
  }

  /**
   * After a solving that found a conflict
   * @returns Required constraints that conflict, with factors that cancel the unknown variables
   */
  public getConflict(): Map<ConstraintDescription, number> {
    const conflict = (this.simplex as UISimplex).getConflict();
    return new Map(
      conflict.map(([entity, factor]) => [
        this.constraints[entity - this.variables.length],
        factor,
      ]),
    );
  }

  /** @returns Whether any coefficient changed */
  private updateTerms(constraints: Iterable<ConstraintDescription>): boolean {
    let changed = false;
    for (const { groupIndex, terms } of constraints) {
      const applied = this.appliedTerms[groupIndex];
      if (terms !== applied) {
        this.appliedTerms[groupIndex] = terms;
        changed ||= terms.some(
          ({ variable, coefficient }, i) =>
            !variable.known && coefficient !== applied[i].coefficient,
        );
      }
    }
    return changed;
  }

  private buildSimplex(): UISimplex {
    if (this.removed.size > 0) {
      this.constraints = this.constraints.filter((constraint) => !this.removed.has(constraint));
      this.constraints.forEach((constraint, i) => {
        constraint.groupIndex = i;
      });
      this.removed.clear();
    }
    const simplex = new UISimplex(this.variables.map(({ priority }) => WEIGHTS[priority]));
    this.variables.forEach((variable, i) => {
      this.appliedValues[i] = variable.suggestedValue;
    });
    for (const constraint of this.constraints) {
      this.addRow(simplex, constraint);
    }
    return simplex;
  }

  private addRow(simplex: UISimplex, constraint: ConstraintDescription): void {
    this.appliedTerms[constraint.groupIndex] = constraint.terms;
    let deviation = (this.appliedConstants[constraint.groupIndex] = sumKnown(constraint));
    const terms: [number, number][] = [];
    for (const { variable, coefficient } of constraint.terms) {
      if (!variable.known) {
        terms.push([variable.groupIndex, coefficient]);
        deviation += coefficient * this.appliedValues[variable.groupIndex];
      }
    }
    simplex.addRow(terms, deviation, ...getWeights(constraint));
  }

  /** @returns Whether anything changed */
  private shift(
    simplex: UISimplex,
    variables: Iterable<UISolverVariable>,
    constraints: Iterable<ConstraintDescription>,
  ): boolean {
    const { appliedValues, appliedConstants } = this;
    let changed = false;
    for (const { groupIndex, suggestedValue } of variables) {
      if (suggestedValue !== appliedValues[groupIndex]) {
        simplex.shift(groupIndex, appliedValues[groupIndex] - suggestedValue);
        appliedValues[groupIndex] = suggestedValue;
        changed = true;
      }
    }
    for (const constraint of constraints) {
      const { groupIndex } = constraint;
      const constant = sumKnown(constraint);
      if (constant !== appliedConstants[groupIndex]) {
        simplex.shift(this.variables.length + groupIndex, constant - appliedConstants[groupIndex]);
        appliedConstants[groupIndex] = constant;
        changed = true;
      }
    }
    return changed;
  }
}

/** @returns Prices of a deviation above and below zero */
function getWeights({ active, priority, relation }: ConstraintDescription): [number, number] {
  const weight = active ? WEIGHTS[priority] : 0;
  return [
    relation === UIRelation.GREATER_THAN ? 0 : weight,
    relation === UIRelation.LESS_THAN ? 0 : weight,
  ];
}

/** Constant of a constraint with the known variables in it */
function sumKnown({ constant, terms }: ConstraintDescription): number {
  for (const { variable, coefficient } of terms) {
    if (variable.known) {
      constant += coefficient * variable.value;
    }
  }
  return constant;
}

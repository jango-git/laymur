import { UIPriority } from "../../miscellaneous/UIPriority.js";
import { UIRelation } from "../../miscellaneous/UIRelation.js";
import { UISolverGroup } from "./UISolverGroup.js";
import type { ConstraintDescription, UISolverVariable } from "./UISolverWrapper.Internal.js";
import { SOLVER_EPSILON } from "./UISolverWrapper.Internal.js";

/**
 * Order the variables of a layout are solved in.
 *
 * A required equality with a single unknown variable gives its value, which may leave another
 * equality with a single unknown. Such chains, a height giving a width through an aspect and the
 * width giving a position, are the steps of the plan and are solved by substitution. What is left,
 * inequalities, preferences and equalities with several unknowns, is split into groups that share
 * no unknown variable, and each group is solved by the simplex method.
 *
 * The plan depends on which variables the constraints relate, not on the values and nonzero
 * coefficients. When that changes, only what follows from the changed constraints is planned again.
 * @internal
 */
export class UISolverPlan {
  /** Variables that required equalities give, each after the ones it follows from */
  private readonly steps = new Set<UISolverVariable>();
  private stepCount = 0;
  /** Required constraints of known variables only, which the steps may contradict */
  private readonly checks = new Set<ConstraintDescription>();
  private readonly groups = new Set<UISolverGroup>();

  /** What to solve again */
  private readonly outdatedSteps = new Set<UISolverVariable>();
  private readonly outdatedChecks = new Set<ConstraintDescription>();
  private readonly outdatedGroups = new Set<UISolverGroup>();
  private outdated = true;

  /** @param constraints All constraints in order of creation */
  constructor(variables: Iterable<UISolverVariable>, constraints: Iterable<ConstraintDescription>) {
    for (const variable of variables) {
      variable.known = variable.priority === UIPriority.P0;
      variable.value = variable.suggestedValue;
      variable.group = undefined;
    }
    const applied: ConstraintDescription[] = [];
    for (const constraint of constraints) {
      constraint.result = undefined;
      constraint.group = undefined;
      if (constraint.active) {
        applied.push(constraint);
      }
    }
    this.planGroups(this.planSteps(applied));
  }

  /**
   * Plans again what follows from constraints that were created, removed, switched or now relate
   * other variables
   */
  public update(changed: ReadonlySet<ConstraintDescription>): void {
    if (this.join(changed)) {
      return;
    }
    /* Grows while walked over, by all that follows from the constraints in it */
    const released = new Set(changed);
    const dissolve = (group: UISolverGroup): void => {
      this.groups.delete(group);
      this.outdatedGroups.delete(group);
      for (const variable of group.variables) {
        variable.group = undefined;
        variable.value = variable.suggestedValue;
      }
      for (const constraint of group.constraints) {
        constraint.group = undefined;
        released.add(constraint);
      }
    };
    for (const constraint of released) {
      this.checks.delete(constraint);
      this.outdatedChecks.delete(constraint);
      if (constraint.group !== undefined) {
        dissolve(constraint.group);
      }
      const variable = constraint.result;
      if (variable !== undefined) {
        constraint.result = undefined;
        variable.known = false;
        variable.value = variable.suggestedValue;
        this.steps.delete(variable);
        this.outdatedSteps.delete(variable);
        for (const dependent of variable.constraints) {
          const planned = dependent.active || dependent.group !== undefined;
          if (planned && dependsOn(dependent, variable)) {
            released.add(dependent);
          }
        }
      }
      if (constraint.active) {
        for (const term of constraint.terms) {
          if (term.variable.group !== undefined) {
            dissolve(term.variable.group);
          }
        }
      }
    }
    const constraints = [...released].filter(({ active }) => active);
    this.planGroups(this.planSteps(constraints.sort((a, b) => a.index - b.index)));
  }

  /**
   * Applies a new priority, relation or enabled state of a constraint that a group solves
   * @returns False if the constraint has to be planned again
   */
  public reweigh(constraint: ConstraintDescription): boolean {
    const { group } = constraint;
    if (group === undefined || givesStep(constraint)) {
      return false;
    }
    group.reweigh(constraint);
    this.outdatedGroups.add(group);
    return true;
  }

  /**
   * Takes a removed constraint out of the group that solves it
   * @returns False if the constraint has to be planned again
   */
  public remove(constraint: ConstraintDescription): boolean {
    const { group } = constraint;
    if (group === undefined) {
      return false;
    }
    this.outdatedGroups.add(group);
    return group.remove(constraint);
  }

  /** Marks everything to be solved again */
  public invalidate(): void {
    this.outdated = true;
  }

  /** Marks what a constraint takes part in, and all that follows from it, to be solved again */
  public invalidateConstraint(constraint: ConstraintDescription): void {
    if (this.outdated) {
      return;
    }
    const variables: UISolverVariable[] = [];
    const add = (related: ConstraintDescription): void => {
      if (related.group !== undefined) {
        related.group.invalidateConstraint(related);
        this.outdatedGroups.add(related.group);
      } else if (related.result === undefined) {
        if (this.checks.has(related)) {
          this.outdatedChecks.add(related);
        }
      } else if (!this.outdatedSteps.has(related.result)) {
        this.outdatedSteps.add(related.result);
        variables.push(related.result);
      }
    };
    add(constraint);
    for (const variable of variables) {
      variable.constraints.forEach(add);
    }
  }

  /** Marks the group of an unknown variable to be solved again for its suggested value */
  public invalidateVariable(variable: UISolverVariable): void {
    if (variable.group !== undefined) {
      variable.group.invalidateVariable(variable);
      this.outdatedGroups.add(variable.group);
    }
  }

  /**
   * Solves the outdated variables for the current constants, coefficients and suggested values
   * @returns Required constraints that conflict, if any. The plan has to go on without one of them
   *   then, and be solved again.
   */
  public solve(): ConstraintDescription[] | undefined {
    const { outdated, outdatedSteps, outdatedChecks, outdatedGroups } = this;
    if (outdated) {
      this.steps.forEach(solveStep);
    } else {
      [...outdatedSteps].sort((a, b) => a.stepIndex - b.stepIndex).forEach(solveStep);
    }
    for (const check of outdated ? this.checks : outdatedChecks) {
      if (!isSatisfied(check)) {
        return findConflict(new Map([[check, 1]]));
      }
    }
    for (const group of outdated ? this.groups : outdatedGroups) {
      if (!group.solve(outdated)) {
        return findConflict(group.getConflict());
      }
    }
    this.outdated = false;
    outdatedSteps.clear();
    outdatedChecks.clear();
    outdatedGroups.clear();
    return undefined;
  }

  /**
   * Adds new constraints to the groups that solve their variables
   * @returns False, with nothing added, if any of them needs more than that
   */
  private join(changed: ReadonlySet<ConstraintDescription>): boolean {
    for (const constraint of changed) {
      const group = findGroup(constraint);
      if (
        !constraint.active ||
        constraint.group !== undefined ||
        constraint.result !== undefined ||
        this.checks.has(constraint) ||
        group === undefined ||
        givesStep(constraint) ||
        constraint.terms.some(({ variable }) => !variable.known && variable.group !== group)
      ) {
        return false;
      }
    }
    for (const constraint of changed) {
      const group = findGroup(constraint) as UISolverGroup;
      constraint.group = group;
      group.add(constraint);
      group.invalidateConstraint(constraint);
      this.outdatedGroups.add(group);
    }
    return true;
  }

  /** @returns Constraints with unknown variables left, in order of creation */
  private planSteps(
    constraints: readonly ConstraintDescription[],
  ): ReadonlySet<ConstraintDescription> {
    const unknownCounts = new Map<ConstraintDescription, number>();
    const queue: ConstraintDescription[] = [];
    for (const constraint of constraints) {
      let count = 0;
      for (const { variable } of constraint.terms) {
        if (!variable.known) {
          count++;
        }
      }
      unknownCounts.set(constraint, count);
      if (count === 1 && isRequiredEquality(constraint)) {
        queue.push(constraint);
      }
    }

    for (const constraint of queue) {
      const variable = constraint.terms.find((term) => !term.variable.known)?.variable;
      if (variable === undefined) {
        continue;
      }
      variable.known = true;
      variable.stepIndex = this.stepCount++;
      variable.step = constraint;
      constraint.result = variable;
      this.steps.add(variable);
      if (!this.outdated) {
        this.outdatedSteps.add(variable);
      }

      for (const dependent of variable.constraints) {
        const count = unknownCounts.get(dependent);
        if (count === undefined || !dependsOn(dependent, variable)) {
          continue;
        }
        unknownCounts.set(dependent, count - 1);
        if (count === 2 && isRequiredEquality(dependent)) {
          queue.push(dependent);
        }
      }
    }

    const unsolved = new Set<ConstraintDescription>();
    for (const [constraint, count] of unknownCounts) {
      if (count > 0) {
        unsolved.add(constraint);
      } else if (constraint.priority === UIPriority.P0 && constraint.result === undefined) {
        this.checks.add(constraint);
        if (!this.outdated) {
          this.outdatedChecks.add(constraint);
        }
      }
    }
    return unsolved;
  }

  /** Puts constraints related through unknown variables, directly or not, into one group */
  private planGroups(unsolved: ReadonlySet<ConstraintDescription>): void {
    for (const first of unsolved) {
      if (first.group !== undefined) {
        continue;
      }
      const members = new Set([first]);
      const variables = new Set<UISolverVariable>();
      for (const constraint of members) {
        for (const { variable } of constraint.terms) {
          if (variable.known || variables.has(variable)) {
            continue;
          }
          variables.add(variable);
          for (const neighbor of variable.constraints) {
            if (unsolved.has(neighbor) && dependsOn(neighbor, variable)) {
              members.add(neighbor);
            }
          }
        }
      }
      const group = new UISolverGroup(
        [...variables],
        [...members].sort((a, b) => a.index - b.index),
      );
      for (const variable of variables) {
        variable.group = group;
      }
      for (const constraint of members) {
        constraint.group = group;
      }
      this.groups.add(group);
      if (!this.outdated) {
        this.outdatedGroups.add(group);
      }
    }
  }
}

/** Gives the variable the value its equality leaves for it */
function solveStep(variable: UISolverVariable): void {
  const { constant, terms } = variable.step as ConstraintDescription;
  let sum = constant;
  let ownCoefficient = 1;
  for (const term of terms) {
    if (term.variable === variable) {
      ownCoefficient = term.coefficient;
    } else {
      sum += term.coefficient * term.variable.value;
    }
  }
  variable.value = -sum / ownCoefficient;
}

/**
 * Adds the steps to a conflict that its known variables follow from. Each step is added with the
 * factor that cancels its variable, so that nothing is left but the P0 variables. The steps go from
 * the last to the first, since a step depends only on the earlier ones.
 * @param factors Conflicting constraints with factors that cancel the unknown variables in their sum
 */
function findConflict(factors: Map<ConstraintDescription, number>): ConstraintDescription[] {
  const coefficients = new Map<UISolverVariable, number>();
  const add = ({ terms }: ConstraintDescription, factor: number): void => {
    for (const { variable, coefficient } of terms) {
      if (variable.known && variable.priority !== UIPriority.P0) {
        coefficients.set(variable, (coefficients.get(variable) ?? 0) + factor * coefficient);
      }
    }
  };
  factors.forEach((factor, constraint) => {
    add(constraint, factor);
  });
  const conflict = [...factors.keys()];
  while (coefficients.size > 0) {
    const last = [...coefficients.keys()].reduce((a, b) => (b.stepIndex > a.stepIndex ? b : a));
    const coefficient = coefficients.get(last) as number;
    if (Math.abs(coefficient) > SOLVER_EPSILON) {
      const step = last.step as ConstraintDescription;
      const own = step.terms.find(({ variable }) => variable === last)?.coefficient as number;
      add(step, -coefficient / own);
      conflict.push(step);
    }
    coefficients.delete(last);
  }
  return conflict;
}

function findGroup({ terms }: ConstraintDescription): UISolverGroup | undefined {
  return terms.find(({ variable }) => variable.group !== undefined)?.variable.group;
}

/** Whether the constraint alone gives the value of a variable */
function givesStep(constraint: ConstraintDescription): boolean {
  return (
    isRequiredEquality(constraint) &&
    constraint.active &&
    constraint.terms.filter(({ variable }) => !variable.known).length === 1
  );
}

/** Whether a value of the variable changes what the constraint holds */
function dependsOn(constraint: ConstraintDescription, variable: UISolverVariable): boolean {
  return constraint.terms.some((term) => term.variable === variable);
}

/** Whether the constraint gives the value of a variable once the others are known */
function isRequiredEquality(constraint: ConstraintDescription): boolean {
  return constraint.priority === UIPriority.P0 && constraint.relation === UIRelation.EQUAL;
}

/** Whether the current values of the variables satisfy the constraint */
function isSatisfied(constraint: ConstraintDescription): boolean {
  let sum = constraint.constant;
  for (const { variable, coefficient } of constraint.terms) {
    sum += coefficient * variable.value;
  }
  switch (constraint.relation) {
    case UIRelation.EQUAL:
      return Math.abs(sum) <= SOLVER_EPSILON;
    case UIRelation.LESS_THAN:
      return sum <= SOLVER_EPSILON;
    case UIRelation.GREATER_THAN:
      return sum >= -SOLVER_EPSILON;
    default:
      throw new Error(
        `isSatisfied.constraint.relation: invalid relation ${String(constraint.relation)}`,
      );
  }
}

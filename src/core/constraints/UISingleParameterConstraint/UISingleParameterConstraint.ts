import type { UILayer } from "../../layers/UILayer/UILayer.js";
import { assertNotDestroyed } from "../../miscellaneous/asserts.js";
import type { UIExpression } from "../../miscellaneous/UIExpression.js";
import type { UIOrientation } from "../../miscellaneous/UIOrientation.js";
import { isOrientationIncluded, resolveOrientation } from "../../miscellaneous/UIOrientation.js";
import type { UIPriority } from "../../miscellaneous/UIPriority.js";
import { resolvePriority } from "../../miscellaneous/UIPriority.js";
import type { UIRelation } from "../../miscellaneous/UIRelation.js";
import { resolveRelation } from "../../miscellaneous/UIRelation.js";
import type { ConstraintDescription } from "../../wrappers/UISolverWrapper/UISolverWrapper.Internal.js";
import { UIConstraint } from "../UIConstraint.js";
import type { UISingleParameterConstraintOptions } from "./UISingleParameterConstraint.Internal.js";

/**
 * Base class for constraints with priority, relation, and orientation. A subclass gives its
 * expression by `buildExpression` and calls `create` at the end of its constructor.
 */
export abstract class UISingleParameterConstraint extends UIConstraint {
  private priorityInternal: UIPriority;
  private relationInternal: UIRelation;
  private orientationInternal: UIOrientation;

  /** Constraint of the solver, set by `create` */
  private constraint!: ConstraintDescription;

  constructor(layer: UILayer, options?: Partial<UISingleParameterConstraintOptions>) {
    super(layer, options?.name);
    this.priorityInternal = resolvePriority(options?.priority);
    this.relationInternal = resolveRelation(options?.relation);
    this.orientationInternal = resolveOrientation(options?.orientation);
  }

  public get priority(): UIPriority {
    return this.priorityInternal;
  }

  public get relation(): UIRelation {
    return this.relationInternal;
  }

  /** Orientations of the layer the constraint is active in, as combined flags */
  public get orientation(): UIOrientation {
    return this.orientationInternal;
  }

  /** Whether the current orientation of the layer is among those of the constraint */
  public get enabled(): boolean {
    return isOrientationIncluded(this.orientationInternal, this.layer.orientation);
  }

  /**
   * Whether the solver applies the constraint. False while the orientation of the layer disables
   * it, or while it conflicts with other required (P0) constraints, the later created of which is
   * not applied. A conflict throws in development builds and warns in production builds.
   */
  public get applied(): boolean {
    return !this.destroyed && this.solverWrapper.isConstraintApplied(this.constraint);
  }

  public set priority(value: UIPriority) {
    assertNotDestroyed(this, "constraint", "UISingleParameterConstraint.priority");
    if (value !== this.priorityInternal) {
      this.priorityInternal = value;
      this.solverWrapper.setConstraintPriority(this.constraint, this.priorityInternal);
    }
  }

  public set relation(value: UIRelation) {
    assertNotDestroyed(this, "constraint", "UISingleParameterConstraint.relation");
    if (value !== this.relationInternal) {
      this.relationInternal = value;
      this.solverWrapper.setConstraintRelation(this.constraint, this.relationInternal);
    }
  }

  public set orientation(value: UIOrientation) {
    assertNotDestroyed(this, "constraint", "UISingleParameterConstraint.orientation");
    if (value !== this.orientationInternal) {
      this.orientationInternal = value;
      this.updateOrientation();
    }
  }

  /** @internal */
  public override updateOrientation(): void {
    this.solverWrapper.setConstraintEnabled(this.constraint, this.enabled);
  }

  /** Adds the constraint to the solver and to its layer, once the subclass can build its expression */
  protected create(): void {
    this.constraint = this.solverWrapper.createConstraint(
      this.buildExpression(),
      this.relation,
      this.priority,
      this.enabled,
      this,
    );
    this.layer.addConstraint(this);
  }

  /** Brings the solver up to date with the expression after a change of the numbers in it */
  protected applyExpression(): void {
    this.solverWrapper.setConstraintExpression(this.constraint, this.buildExpression());
  }

  protected override destroyInternal(): void {
    this.solverWrapper.removeConstraint(this.constraint);
  }

  /** Expression the relation holds against 0 */
  protected abstract buildExpression(): UIExpression;
}

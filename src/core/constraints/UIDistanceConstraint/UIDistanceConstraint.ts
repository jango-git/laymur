import { assertNotDestroyed, assertValidNumber } from "../../miscellaneous/asserts.js";
import type { UIPlaneElement, UIPointElement } from "../../miscellaneous/shared.js";
import { UIExpression } from "../../miscellaneous/UIExpression.js";
import { addAnchor, DEFAULT_ANCHOR } from "../constraintAnchors.js";
import { assertValidConstraintArguments } from "../constraintAsserts.js";
import { UISingleParameterConstraint } from "../UISingleParameterConstraint/UISingleParameterConstraint.js";
import type { UIDistanceConstraintOptions } from "./UIDistanceConstraint.Internal.js";
import { assertValidDistanceConstraintOptions } from "./UIDistanceConstraint.Internal.js";

/** Maintains distance between elements along one axis with configurable anchors */
export abstract class UIDistanceConstraint extends UISingleParameterConstraint {
  private anchorAInternal: number;
  private anchorBInternal: number;
  private distanceInternal: number;

  /** @param vertical True to measure along the vertical axis */
  constructor(
    public readonly a: UIPointElement | UIPlaneElement,
    public readonly b: UIPointElement | UIPlaneElement,
    options: Partial<UIDistanceConstraintOptions>,
    private readonly vertical: boolean,
  ) {
    assertValidDistanceConstraintOptions(options);

    super(assertValidConstraintArguments(a, b, "UIDistanceConstraint.constructor"), options);

    this.anchorAInternal = options.anchorA ?? DEFAULT_ANCHOR;
    this.anchorBInternal = options.anchorB ?? DEFAULT_ANCHOR;
    this.distanceInternal = options.distance ?? 0;

    this.create();
  }

  /** Distance from the anchor on A to the anchor on B (B - A) in world units */
  public get distance(): number {
    return this.distanceInternal;
  }

  /** Anchor on element A (0 = left or bottom, 0.5 = center, 1 = right or top) */
  public get anchorA(): number {
    return this.anchorAInternal;
  }

  /** Anchor on element B (0 = left or bottom, 0.5 = center, 1 = right or top) */
  public get anchorB(): number {
    return this.anchorBInternal;
  }

  public set distance(value: number) {
    assertNotDestroyed(this, "constraint", "UIDistanceConstraint.distance");
    assertValidNumber(value, "UIDistanceConstraint.distance");
    if (this.distanceInternal !== value) {
      this.distanceInternal = value;
      this.applyExpression();
    }
  }

  public set anchorA(value: number) {
    assertNotDestroyed(this, "constraint", "UIDistanceConstraint.anchorA");
    assertValidNumber(value, "UIDistanceConstraint.anchorA");
    if (this.anchorAInternal !== value) {
      this.anchorAInternal = value;
      this.applyExpression();
    }
  }

  public set anchorB(value: number) {
    assertNotDestroyed(this, "constraint", "UIDistanceConstraint.anchorB");
    assertValidNumber(value, "UIDistanceConstraint.anchorB");
    if (this.anchorBInternal !== value) {
      this.anchorBInternal = value;
      this.applyExpression();
    }
  }

  /** Anchor position on B minus anchor position on A minus the distance */
  protected override buildExpression(): UIExpression {
    const expression = new UIExpression(-this.distanceInternal);
    addAnchor(expression, this.b, this.anchorBInternal, this.vertical, 1);
    addAnchor(expression, this.a, this.anchorAInternal, this.vertical, -1);
    return expression;
  }
}

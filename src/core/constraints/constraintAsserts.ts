import { UILayer } from "../layers/UILayer/UILayer.js";
import { EPSILON } from "../miscellaneous/math.js";
import type { UILayerElement } from "../miscellaneous/shared.js";
import { isUILayerElement } from "../miscellaneous/shared.js";
import type { UIExpression } from "../miscellaneous/UIExpression.js";

/**
 * Returns the layer of A and B. Outside production builds, throws if A or B is destroyed, is
 * neither a layer nor a layer element, or lies on another layer, or if both are layers.
 * @param subject Constraint name for error messages
 */
export function assertValidConstraintArguments(a: unknown, b: unknown, subject: string): UILayer {
  if (process.env.NODE_ENV !== "production") {
    assertNotDestroyed(a, "A", subject);
    assertNotDestroyed(b, "B", subject);

    if (a instanceof UILayer && b instanceof UILayer) {
      throw new Error(`${subject}: layer cannot be snapped to another layer`);
    }

    let layerA: UILayer;
    let layerB: UILayer;

    if (a instanceof UILayer) {
      layerA = a;
    } else if (isUILayerElement(a)) {
      layerA = a.layer;
    } else {
      throw new Error(`${subject}: A must be a UILayer or a UILayerElement`);
    }

    if (b instanceof UILayer) {
      layerB = b;
    } else if (isUILayerElement(b)) {
      layerB = b.layer;
    } else {
      throw new Error(`${subject}: B must be a UILayer or a UILayerElement`);
    }

    if (layerA !== layerB) {
      throw new Error(`${subject}: elements must be on the same layer`);
    }

    return layerA;
  }

  if (a instanceof UILayer) {
    return a;
  }
  if (isUILayerElement(a)) {
    return a.layer;
  }
  if (b instanceof UILayer) {
    return b;
  }
  if (isUILayerElement(b)) {
    return b.layer;
  }

  throw new Error(`${subject}: A or B must be a UILayer or a UILayerElement`);
}

/**
 * Returns the layer of A, B and C. Outside production builds, throws if a subject is destroyed or
 * of a wrong kind, the subjects lie on different layers, C equals A or B, or A equals B with
 * anchors closer than `EPSILON`.
 * @param subject Constraint name for error messages
 */
export function assertValidInterpolationConstraintArguments(
  subject: string,
  a: unknown,
  b: unknown,
  c: unknown,
  anchorA: number,
  anchorB: number,
): UILayer {
  if (process.env.NODE_ENV !== "production") {
    assertNotDestroyed(a, "A", subject);
    assertNotDestroyed(b, "B", subject);
    assertNotDestroyed(c, "C", subject);

    if (c instanceof UILayer) {
      throw new Error(`${subject}: C cannot be a layer`);
    }

    if (!isUILayerElement(c)) {
      throw new Error(`${subject}: C must be a UILayerElement`);
    }

    let layerA: UILayer;
    let layerB: UILayer;

    if (a instanceof UILayer || isUILayerElement(a)) {
      layerA = a instanceof UILayer ? a : a.layer;
    } else {
      throw new Error(`${subject}: A must be a UILayer or a UILayerElement`);
    }

    if (b instanceof UILayer || isUILayerElement(b)) {
      layerB = b instanceof UILayer ? b : b.layer;
    } else {
      throw new Error(`${subject}: B must be a UILayer or a UILayerElement`);
    }

    const layerC = c.layer;

    if (layerA !== layerB || layerA !== layerC) {
      throw new Error(`${subject}: all elements must be on the same layer`);
    }

    if (c === a || c === b) {
      throw new Error(`${subject}: C cannot be equal to A or B`);
    }

    if (a === b) {
      if (Math.abs(anchorA - anchorB) <= EPSILON) {
        throw new Error(
          `${subject}: when A and B are the same, anchorA and anchorB must differ by more than ${EPSILON}`,
        );
      }
    }

    return layerA;
  }

  if (isUILayerElement(a)) {
    return a.layer;
  }
  if (isUILayerElement(b)) {
    return b.layer;
  }
  if (a instanceof UILayer) {
    return a;
  }
  if (b instanceof UILayer) {
    return b;
  }

  throw new Error(`${subject}: A or B must be a UILayer or a UILayerElement`);
}

/**
 * Returns the layer of the element. Outside production builds, throws if the element is destroyed.
 * @param subject Constraint name for error messages
 */
export function assertValidConstraintElement(element: UILayerElement, subject: string): UILayer {
  if (process.env.NODE_ENV !== "production") {
    assertNotDestroyed(element, "element", subject);
  }
  return element.layer;
}

/**
 * Returns the layer. Outside production builds, throws if the layer is destroyed or the
 * expressions refer to a variable that does not exist in it.
 * @param subject Constraint name for error messages
 */
export function assertValidConstraintExpressions(
  layer: UILayer,
  expressions: UIExpression[],
  subject: string,
): UILayer {
  if (process.env.NODE_ENV !== "production") {
    assertNotDestroyed(layer, "layer", subject);
    for (const expression of expressions) {
      for (const [variableIndex] of expression.prepareTerms()) {
        if (!layer.solverWrapper.hasVariable(variableIndex)) {
          throw new Error(`${subject}: variable ${variableIndex} does not exist`);
        }
      }
    }
  }
  return layer;
}

/**
 * Throws if the element or layer is destroyed. A constraint made with a destroyed subject would
 * stay in the layer without a solver constraint.
 */
function assertNotDestroyed(value: unknown, name: string, subject: string): void {
  if (
    typeof value === "object" &&
    value !== null &&
    "destroyed" in value &&
    value.destroyed === true
  ) {
    throw new Error(`${subject}: ${name} is destroyed`);
  }
}

import type { UIPlaneElement, UIPointElement } from "../miscellaneous/shared.js";
import { isUIPlaneElement, isUIPointElement } from "../miscellaneous/shared.js";
import type { UIExpression } from "../miscellaneous/UIExpression.js";

export const DEFAULT_ANCHOR = 0.5;

/**
 * Adds the position of an anchor along one axis times a factor: position + size * anchor for a plane
 * element, and the position itself for a point element.
 * @param anchor Anchor on the element (0 = left or bottom, 0.5 = center, 1 = right or top)
 * @param vertical True for the vertical axis
 * @throws If the element is neither a point nor a plane element
 */
export function addAnchor(
  expression: UIExpression,
  element: UIPointElement | UIPlaneElement,
  anchor: number,
  vertical: boolean,
  factor: number,
): void {
  if (!isUIPointElement(element)) {
    throw new Error("addAnchor.element: element is neither a point nor a plane element");
  }
  expression.plus(vertical ? element.yVariable : element.xVariable, factor);
  if (isUIPlaneElement(element)) {
    expression.plus(vertical ? element.hVariable : element.wVariable, anchor * factor);
  }
}

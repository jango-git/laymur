import type {
  UIAspectConstraint,
  UIHeightConstraint,
  UIHorizontalDistanceConstraint,
  UIHorizontalInterpolationConstraint,
  UIVerticalDistanceConstraint,
  UIVerticalInterpolationConstraint,
  UIWidthConstraint,
} from "../core/index.js";
import { UIAnchor } from "../core/index.js";
import { isUIPlaneElement } from "../core/miscellaneous/shared.js";
import type { DebugColor } from "./UIDebugBuffer.js";
import type { UIDebugOverlay } from "./UIDebugOverlay.js";

/** Half the length of the ticks at the ends of a distance, in layer units */
const TICK_SIZE = 10;
/** Half the length of the marker of an interpolation, in layer units */
const MARKER_SIZE = 12;
/** Distance of a label from the line it belongs to, in layer units */
const LABEL_OFFSET = 20;

/** Element, layer or safe area a constraint refers to */
interface AxisElement {
  x: number;
  y: number;
}

/** Whether the constraint refers to the layer or its safe area rather than to an element */
function isLayerArea(element: AxisElement): boolean {
  return !(element instanceof UIAnchor);
}

function anchorX(element: AxisElement, anchor: number): number {
  return isUIPlaneElement(element) ? element.x + element.width * anchor : element.x;
}

function anchorY(element: AxisElement, anchor: number): number {
  return isUIPlaneElement(element) ? element.y + element.height * anchor : element.y;
}

function centerX(element: AxisElement): number {
  return isUIPlaneElement(element) ? element.centerX : element.x;
}

function centerY(element: AxisElement): number {
  return isUIPlaneElement(element) ? element.centerY : element.y;
}

export function drawWidth(
  constraint: UIWidthConstraint,
  overlay: UIDebugOverlay,
  color: DebugColor,
): void {
  const { x, y, oppositeX, width, centerX: middleX, centerY: middleY } = constraint.element;
  if (width <= 0) {
    return;
  }
  overlay.lines.add(x, y, 0, oppositeX, y, 0, color);
  overlay.labels.add("W: " + width.toFixed(0), middleX, middleY - LABEL_OFFSET, 0, 0, color);
}

export function drawHeight(
  constraint: UIHeightConstraint,
  overlay: UIDebugOverlay,
  color: DebugColor,
): void {
  const { x, y, oppositeY, height, centerX: middleX, centerY: middleY } = constraint.element;
  if (height <= 0) {
    return;
  }
  overlay.lines.add(x, y, 0, x, oppositeY, 0, color);
  overlay.labels.add("H: " + height.toFixed(0), middleX - LABEL_OFFSET, middleY, 0, 0, color);
}

export function drawAspect(
  constraint: UIAspectConstraint,
  overlay: UIDebugOverlay,
  color: DebugColor,
): void {
  const { x, y, oppositeX, oppositeY, width, height } = constraint.element;
  if (width <= 0 || height <= 0) {
    return;
  }
  overlay.lines.add(x, y, 0, oppositeX, oppositeY, 0, color);
  overlay.labels.add(
    constraint.aspect.toFixed(2) + " (" + width.toFixed(0) + "x" + height.toFixed(0) + ")",
    (x + oppositeX) / 2,
    (y + oppositeY) / 2,
    0,
    Math.atan2(oppositeY - y, oppositeX - x),
    color,
  );
}

export function drawHorizontalDistance(
  constraint: UIHorizontalDistanceConstraint,
  overlay: UIDebugOverlay,
  color: DebugColor,
): void {
  const { a, b } = constraint;
  const fromX = anchorX(a, constraint.anchorA);
  const toX = anchorX(b, constraint.anchorB);
  const fromY = centerY(a);
  const toY = centerY(b);
  const y = isLayerArea(a) ? toY : isLayerArea(b) ? fromY : (fromY + toY) / 2;
  overlay.lines.add(fromX, y, 0, toX, y, 0, color);
  overlay.lines.add(fromX, y - TICK_SIZE, 0, fromX, y + TICK_SIZE, 0, color);
  overlay.lines.add(toX, y - TICK_SIZE, 0, toX, y + TICK_SIZE, 0, color);
  overlay.labels.add(
    "HD: " + constraint.distance.toFixed(0),
    (fromX + toX) / 2,
    y + LABEL_OFFSET,
    0,
    0,
    color,
  );
}

export function drawVerticalDistance(
  constraint: UIVerticalDistanceConstraint,
  overlay: UIDebugOverlay,
  color: DebugColor,
): void {
  const { a, b } = constraint;
  const fromY = anchorY(a, constraint.anchorA);
  const toY = anchorY(b, constraint.anchorB);
  const fromX = centerX(a);
  const toX = centerX(b);
  const x = isLayerArea(a) ? toX : isLayerArea(b) ? fromX : (fromX + toX) / 2;
  overlay.lines.add(x, fromY, 0, x, toY, 0, color);
  overlay.lines.add(x - TICK_SIZE, fromY, 0, x + TICK_SIZE, fromY, 0, color);
  overlay.lines.add(x - TICK_SIZE, toY, 0, x + TICK_SIZE, toY, 0, color);
  overlay.labels.add(
    "VD: " + constraint.distance.toFixed(0),
    x + LABEL_OFFSET,
    (fromY + toY) / 2,
    0,
    0,
    color,
  );
}

export function drawHorizontalInterpolation(
  constraint: UIHorizontalInterpolationConstraint,
  overlay: UIDebugOverlay,
  color: DebugColor,
): void {
  const { a, b, c } = constraint;
  const fromX = anchorX(a, constraint.anchorA);
  const toX = anchorX(b, constraint.anchorB);
  const markerX = anchorX(c, constraint.anchorC);
  const y = (centerY(a) + centerY(b)) / 2;
  overlay.lines.add(fromX, y, 0, toX, y, 0, color);
  overlay.lines.add(markerX, y - MARKER_SIZE, 0, markerX, y + MARKER_SIZE, 0, color);
  overlay.labels.add("hi: " + constraint.t.toFixed(2), markerX, y + LABEL_OFFSET, 0, 0, color);
}

export function drawVerticalInterpolation(
  constraint: UIVerticalInterpolationConstraint,
  overlay: UIDebugOverlay,
  color: DebugColor,
): void {
  const { a, b, c } = constraint;
  const fromY = anchorY(a, constraint.anchorA);
  const toY = anchorY(b, constraint.anchorB);
  const markerY = anchorY(c, constraint.anchorC);
  const x = (centerX(a) + centerX(b)) / 2;
  overlay.lines.add(x, fromY, 0, x, toY, 0, color);
  overlay.lines.add(x - MARKER_SIZE, markerY, 0, x + MARKER_SIZE, markerY, 0, color);
  overlay.labels.add("vi: " + constraint.t.toFixed(2), x + LABEL_OFFSET, markerY, 0, 0, color);
}

/** Draws a constraint of any kind the functions above cover */
export type ConstraintShape<T> = (
  constraint: T,
  overlay: UIDebugOverlay,
  color: DebugColor,
) => void;

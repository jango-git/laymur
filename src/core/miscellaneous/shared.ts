import type { FerrsignView1 } from "ferrsign";

import { UILayer } from "../layers/UILayer/UILayer.js";
import type { UISolverVariable } from "../wrappers/UISolverWrapper/UISolverWrapper.Internal.js";

/** Objects that belong to a UI layer */
export interface UILayerElement {
  readonly layer: UILayer;
}

/** UI elements with position in 2D space */
export interface UIPointElement {
  /** Solver variable for x coordinate */
  readonly xVariable: UISolverVariable;
  /** Solver variable for y coordinate */
  readonly yVariable: UISolverVariable;

  /** X coordinate in world units */
  readonly x: number;
  /** Y coordinate in world units */
  readonly y: number;
}

/** UI elements with position and dimensions */
export interface UIPlaneElement extends UIPointElement {
  /** Solver variable for width */
  readonly wVariable: UISolverVariable;
  /** Solver variable for height */
  readonly hVariable: UISolverVariable;

  /** Width in world units */
  readonly width: number;
  /** Height in world units */
  readonly height: number;

  /** Opposite X coordinate in world units */
  readonly oppositeX: number;
  /** Opposite Y coordinate in world units */
  readonly oppositeY: number;

  /** Center X coordinate in world units */
  readonly centerX: number;
  /** Center Y coordinate in world units */
  readonly centerY: number;
}

/** UI elements whose content has its own aspect ratio, such as a picture or laid out text */
export interface UIContentAspectElement {
  /** Width of the content divided by its height */
  readonly contentAspect: number;
  /** Signal fired with the new aspect when the content changes it */
  readonly signalContentAspectChanged: FerrsignView1<number>;
}

export function isUIContentAspectElement(obj: unknown): obj is UIContentAspectElement {
  return (
    typeof obj === "object" &&
    obj !== null &&
    "contentAspect" in obj &&
    "signalContentAspectChanged" in obj
  );
}

export function isUILayerElement(obj: unknown): obj is UILayerElement {
  return typeof obj === "object" && obj !== null && "layer" in obj && obj.layer instanceof UILayer;
}

/** Tells by the solver variables. Reading a coordinate would solve the layout. */
export function isUIPointElement(obj: unknown): obj is UIPointElement {
  return (
    typeof obj === "object" &&
    obj !== null &&
    typeof (obj as UIPointElement).xVariable === "object" &&
    typeof (obj as UIPointElement).yVariable === "object" &&
    "x" in obj &&
    "y" in obj
  );
}

/** Tells by the solver variables. Reading a size would solve the layout. */
export function isUIPlaneElement(obj: unknown): obj is UIPlaneElement {
  return (
    isUIPointElement(obj) &&
    typeof (obj as UIPlaneElement).wVariable === "object" &&
    typeof (obj as UIPlaneElement).hVariable === "object" &&
    "width" in obj &&
    "height" in obj
  );
}

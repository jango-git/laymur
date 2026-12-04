import { Matrix4, Vector3, Vector4 } from "three";

import type { UISingleParameterConstraint } from "../core/constraints/UISingleParameterConstraint/UISingleParameterConstraint.js";
import type { UILayer } from "../core/index.js";
import {
  UIAspectConstraint,
  UIColor,
  UIDummy,
  UIHeightConstraint,
  UIHorizontalDistanceConstraint,
  UIHorizontalInterpolationConstraint,
  UIVerticalDistanceConstraint,
  UIVerticalInterpolationConstraint,
  UIWidthConstraint,
} from "../core/index.js";
import type { ConstraintShape } from "./constraintShapes.js";
import {
  drawAspect,
  drawHeight,
  drawHorizontalDistance,
  drawHorizontalInterpolation,
  drawVerticalDistance,
  drawVerticalInterpolation,
  drawWidth,
} from "./constraintShapes.js";
import { UIDebugOverlay } from "./UIDebugOverlay.js";

/** What a layer debug view can show: a kind of constraint, or the frames of the elements */
export type UILayerDebugKind =
  | "aspect"
  | "height"
  | "width"
  | "horizontalDistance"
  | "horizontalInterpolation"
  | "verticalDistance"
  | "verticalInterpolation"
  | "bounds";

/** Every constraint kind is shown by default, the frames of the elements are not */
export interface UILayerDebugOptions {
  showAspect: boolean;
  showHeight: boolean;
  showWidth: boolean;
  showHorizontalDistance: boolean;
  showHorizontalInterpolation: boolean;
  showVerticalDistance: boolean;
  showVerticalInterpolation: boolean;
  /**
   * Frames of the elements as drawn with their micro, at their depth, so that with
   * `UIExplodedViewDebug` each frame stands at the level of its element. Hidden elements and
   * elements that draw nothing, such as `UIDummy`, are framed too.
   */
  showBounds: boolean;
  /** Color of each kind, cyan for constraints and magenta for frames if omitted */
  colors: Partial<Record<UILayerDebugKind, UIColor>>;
}

const CONSTRAINT_SHAPES: readonly {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Constructors of the constraint classes take different arguments
  type: abstract new (...args: any[]) => UISingleParameterConstraint;
  kind: UILayerDebugKind;
  shape: ConstraintShape<never>;
}[] = [
  { type: UIAspectConstraint, kind: "aspect", shape: drawAspect },
  { type: UIHeightConstraint, kind: "height", shape: drawHeight },
  { type: UIWidthConstraint, kind: "width", shape: drawWidth },
  {
    type: UIHorizontalDistanceConstraint,
    kind: "horizontalDistance",
    shape: drawHorizontalDistance,
  },
  {
    type: UIHorizontalInterpolationConstraint,
    kind: "horizontalInterpolation",
    shape: drawHorizontalInterpolation,
  },
  { type: UIVerticalDistanceConstraint, kind: "verticalDistance", shape: drawVerticalDistance },
  {
    type: UIVerticalInterpolationConstraint,
    kind: "verticalInterpolation",
    shape: drawVerticalInterpolation,
  },
];

const UNIT_SQUARE: readonly (readonly [number, number])[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

const TEMP_MATRIX = new Matrix4();
const TEMP_START = new Vector3();
const TEMP_END = new Vector3();

/**
 * Draws the constraints of a layer and the frames of its elements over the layer as lines labeled
 * with the measured values. Everything is drawn in two draw calls, and a layer drawn only on
 * change draws again only when what is shown changed. It follows constraints added and removed
 * later, and stops once the layer is destroyed.
 */
export class UILayerDebug {
  /** Color of each kind. Change a color in place to recolor its kind. */
  public readonly colors: Readonly<Record<UILayerDebugKind, UIColor>>;

  private readonly shown: Record<UILayerDebugKind, boolean>;
  private readonly overlay: UIDebugOverlay;
  private readonly linearColors = new Map<UILayerDebugKind, Vector4>();
  private destroyedInternal = false;

  constructor(
    public readonly layer: UILayer,
    options?: Partial<UILayerDebugOptions>,
  ) {
    this.shown = {
      aspect: options?.showAspect ?? true,
      height: options?.showHeight ?? true,
      width: options?.showWidth ?? true,
      horizontalDistance: options?.showHorizontalDistance ?? true,
      horizontalInterpolation: options?.showHorizontalInterpolation ?? true,
      verticalDistance: options?.showVerticalDistance ?? true,
      verticalInterpolation: options?.showVerticalInterpolation ?? true,
      bounds: options?.showBounds ?? false,
    };
    const colors = options?.colors ?? {};
    const pick = (kind: UILayerDebugKind): UIColor =>
      colors[kind] ?? new UIColor(kind === "bounds" ? "magenta" : "cyan");
    this.colors = {
      aspect: pick("aspect"),
      height: pick("height"),
      width: pick("width"),
      horizontalDistance: pick("horizontalDistance"),
      horizontalInterpolation: pick("horizontalInterpolation"),
      verticalDistance: pick("verticalDistance"),
      verticalInterpolation: pick("verticalInterpolation"),
      bounds: pick("bounds"),
    };
    for (const kind of Object.keys(this.colors) as UILayerDebugKind[]) {
      this.linearColors.set(kind, new Vector4());
    }
    this.overlay = new UIDebugOverlay(layer);
    layer.signalSynchronizing.on(this.handleSynchronizing);
    layer.signalDestroyed.on(this.handleLayerDestroyed);
  }

  public get showAspect(): boolean {
    return this.shown.aspect;
  }

  public get showHeight(): boolean {
    return this.shown.height;
  }

  public get showWidth(): boolean {
    return this.shown.width;
  }

  public get showHorizontalDistance(): boolean {
    return this.shown.horizontalDistance;
  }

  public get showHorizontalInterpolation(): boolean {
    return this.shown.horizontalInterpolation;
  }

  public get showVerticalDistance(): boolean {
    return this.shown.verticalDistance;
  }

  public get showVerticalInterpolation(): boolean {
    return this.shown.verticalInterpolation;
  }

  /** Whether the frames of the elements are shown, see `UILayerDebugOptions.showBounds` */
  public get showBounds(): boolean {
    return this.shown.bounds;
  }

  public set showAspect(value: boolean) {
    this.shown.aspect = value;
  }

  public set showHeight(value: boolean) {
    this.shown.height = value;
  }

  public set showWidth(value: boolean) {
    this.shown.width = value;
  }

  public set showHorizontalDistance(value: boolean) {
    this.shown.horizontalDistance = value;
  }

  public set showHorizontalInterpolation(value: boolean) {
    this.shown.horizontalInterpolation = value;
  }

  public set showVerticalDistance(value: boolean) {
    this.shown.verticalDistance = value;
  }

  public set showVerticalInterpolation(value: boolean) {
    this.shown.verticalInterpolation = value;
  }

  public set showBounds(value: boolean) {
    this.shown.bounds = value;
  }

  /** Removes the overlay from the layer. Does nothing if already destroyed. */
  public destroy(): void {
    if (this.destroyedInternal) {
      return;
    }
    this.destroyedInternal = true;
    this.layer.signalSynchronizing.off(this.handleSynchronizing);
    this.layer.signalDestroyed.off(this.handleLayerDestroyed);
    this.overlay.destroy();
  }

  private resolveColor(kind: UILayerDebugKind): Vector4 {
    const color = this.linearColors.get(kind) as Vector4;
    return this.colors[kind].toGLSLColor(color);
  }

  private drawConstraints(): void {
    for (const constraint of this.layer.constraintRegistry) {
      const entry = CONSTRAINT_SHAPES.find(({ type }) => constraint instanceof type);
      const shown = constraint as UISingleParameterConstraint;
      if (entry !== undefined && this.shown[entry.kind] && shown.enabled) {
        (entry.shape as ConstraintShape<UISingleParameterConstraint>)(
          shown,
          this.overlay,
          this.resolveColor(entry.kind),
        );
      }
    }
  }

  private drawBounds(): void {
    const color = this.resolveColor("bounds");
    for (const element of this.layer.elementRegistry) {
      if (!(element instanceof UIDummy)) {
        continue;
      }
      element.computeVisualTransform(true, TEMP_MATRIX, element.renderDepth);
      for (let index = 0; index < UNIT_SQUARE.length; index++) {
        const [startX, startY] = UNIT_SQUARE[index];
        const [endX, endY] = UNIT_SQUARE[(index + 1) % UNIT_SQUARE.length];
        TEMP_START.set(startX, startY, 0).applyMatrix4(TEMP_MATRIX);
        TEMP_END.set(endX, endY, 0).applyMatrix4(TEMP_MATRIX);
        this.overlay.lines.add(
          TEMP_START.x,
          TEMP_START.y,
          TEMP_START.z,
          TEMP_END.x,
          TEMP_END.y,
          TEMP_END.z,
          color,
        );
      }
    }
  }

  private readonly handleSynchronizing = (): void => {
    this.overlay.begin();
    this.drawConstraints();
    if (this.shown.bounds) {
      this.drawBounds();
    }
    this.overlay.end();
  };

  private readonly handleLayerDestroyed = (): void => {
    this.destroy();
  };
}

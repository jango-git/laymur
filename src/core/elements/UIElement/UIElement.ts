import { Matrix4 } from "three";

import type { UILayer } from "../../layers/UILayer/UILayer.js";
import type { UIProperty } from "../../miscellaneous/generic-plane/shared.js";
import type { UIMask } from "../../miscellaneous/mask/UIMask.js";
import type { UIBlendMode } from "../../miscellaneous/UIBlendMode.js";
import { blendModeToFactor } from "../../miscellaneous/UIBlendMode.js";
import type { UIMode } from "../../miscellaneous/UIMode.js";
import { isUIModeVisible } from "../../miscellaneous/UIMode.js";
import type { UITransparencyMode } from "../../miscellaneous/UITransparencyMode.js";
import type { UISceneWrapperView } from "../../wrappers/UISceneWrapper/UISceneWrapper.Internal.js";
import { UIDrawnElement } from "../UIDrawnElement/UIDrawnElement.js";
import type { UIElementOptions } from "./UIElement.Internal.js";
import {
  ELEMENT_DEFAULT_BLEND_MODE,
  ELEMENT_DEFAULT_HUE,
  ELEMENT_DEFAULT_LIGHTNESS,
  ELEMENT_DEFAULT_SATURATION,
  ELEMENT_DEFAULT_TRANSPARENCY_MODE,
  packHSL,
} from "./UIElement.Internal.js";

const TEMP_TRANSFORM = new Matrix4();

/**
 * Base class for UI elements drawn as a quad with a custom fragment shader.
 *
 * The source defines `vec4 draw()` and reads `p_uv` and each property as `p_<name>`.
 * Textures are uniforms, other properties are per instance, so elements sharing the source
 * and textures batch together. Update properties with `sceneWrapper.setProperties`.
 */
export abstract class UIElement extends UIDrawnElement {
  protected readonly sceneWrapper: UISceneWrapperView;
  protected planeHandler: number;

  private transparencyModeInternal: UITransparencyMode;
  private blendModeInternal: UIBlendMode;
  private hueInternal: number;
  private saturationInternal: number;
  private lightnessInternal: number;
  private readonly hslValue = { h: 0, s: 0, l: 0 };
  /** Whether the color of the element is fully transparent, see applyColorAlpha */
  private transparent = false;

  /** Layout, draw order and micro transform the plane was last placed by */
  private placedSolverVersion = -1;
  private placedX = NaN;
  private placedY = NaN;
  private placedWidth = NaN;
  private placedHeight = NaN;
  private placedOrderVersion = -1;
  private placedMicroVersion = -1;
  /** Layout version content sized by the element was last measured at */
  private measuredSolverVersion = -1;

  /** Mask as last applied to the plane, compared every frame, see applyMask */
  private appliedMask: UIMask | null = null;
  private appliedMaskVersion = -1;
  private appliedMaskHandler = -1;

  constructor(
    layer: UILayer,
    source: string,
    properties: Record<string, UIProperty>,
    options?: Partial<UIElementOptions>,
  ) {
    super(layer, options);

    this.transparencyModeInternal = options?.transparencyMode ?? ELEMENT_DEFAULT_TRANSPARENCY_MODE;
    this.blendModeInternal = options?.blendMode ?? ELEMENT_DEFAULT_BLEND_MODE;
    this.hueInternal = options?.hue ?? ELEMENT_DEFAULT_HUE;
    this.saturationInternal = options?.saturation ?? ELEMENT_DEFAULT_SATURATION;
    this.lightnessInternal = options?.lightness ?? ELEMENT_DEFAULT_LIGHTNESS;

    this.sceneWrapper = this.layer.sceneWrapper;
    this.planeHandler = this.createPlane(
      source,
      properties,
      /*
       * A plane created during a frame is placed on the next one. Until then it is collapsed to
       * zero size at its own depth, since planes may not share one.
       */
      new Matrix4().makeScale(0, 0, 1).setPosition(0, 0, this.renderDepth),
    );
    this.applyMask();
  }

  /** Alpha blending mode */
  public get transparencyMode(): UITransparencyMode {
    return this.transparencyModeInternal;
  }

  /** Color blending mode (only affects BLEND transparency) */
  public get blendMode(): UIBlendMode {
    return this.blendModeInternal;
  }

  /**
   * Hue shift in degrees. Applied to the linear color, so the hue of a color is not the one a
   * color picker shows for its sRGB value.
   */
  public get hue(): number {
    return this.hueInternal;
  }

  /** Saturation multiplier (1 = unchanged, 0 = grayscale), applied to the linear color */
  public get saturation(): number {
    return this.saturationInternal;
  }

  /** Lightness offset (0 = unchanged), applied to the linear color */
  public get lightness(): number {
    return this.lightnessInternal;
  }

  /** Controls visibility and interactivity */
  public override get mode(): UIMode {
    /* A setter overridden alone would hide the getter of UIDummy, and reads would return undefined */
    return this.modeInternal;
  }

  /** Whether the layout, the draw order or the micro transform changed since the plane was last placed */
  protected get placementChanged(): boolean {
    return (
      this.checkMoved() ||
      this.orderWrapper.version !== this.placedOrderVersion ||
      this.micro.version !== this.placedMicroVersion
    );
  }

  private get planeVisible(): boolean {
    return isUIModeVisible(this.modeInternal) && !this.transparent;
  }

  public set transparencyMode(value: UITransparencyMode) {
    if (this.transparencyModeInternal !== value) {
      this.transparencyModeInternal = value;
      this.sceneWrapper.setTransparency(this.planeHandler, value);
    }
  }

  public set blendMode(value: UIBlendMode) {
    if (this.blendModeInternal !== value) {
      this.blendModeInternal = value;
      this.sceneWrapper.setBlend(this.planeHandler, blendModeToFactor(value));
    }
  }

  public set hue(value: number) {
    if (this.hueInternal !== value) {
      this.hueInternal = value;
      this.applyHSL();
    }
  }

  public set saturation(value: number) {
    if (this.saturationInternal !== value) {
      this.saturationInternal = value;
      this.applyHSL();
    }
  }

  public set lightness(value: number) {
    if (this.lightnessInternal !== value) {
      this.lightnessInternal = value;
      this.applyHSL();
    }
  }

  public override set mode(value: UIMode) {
    if (this.modeInternal !== value) {
      const planeVisible = this.planeVisible;
      super.mode = value;
      this.applyPlaneVisibility(planeVisible);
    }
  }

  protected override destroyInternal(): void {
    this.sceneWrapper.destroyPlane(this.planeHandler);
    super.destroyInternal();
  }

  protected setPlaneTransform(): void {
    if (this.placementChanged) {
      this.sceneWrapper.setTransform(
        this.planeHandler,
        this.computeVisualTransform(true, TEMP_TRANSFORM, this.renderDepth),
      );
      this.recordPlacement();
    }
  }

  /**
   * Whether the layout changed since the last call. Content that depends on the element size,
   * such as text, reads the size only then, since a read runs the solver.
   */
  protected consumeLayoutChange(): boolean {
    const version = this.solverWrapper.version;
    if (version === this.measuredSolverVersion) {
      return false;
    }
    this.measuredSolverVersion = version;
    return true;
  }

  /**
   * Hides the plane while the color of the element is fully transparent, so it is not drawn. The
   * mode and the input of the element stay as they are. Subclasses whose shader multiplies its
   * output by a color call it when the color changes.
   * @param alpha Alpha of the color
   */
  protected applyColorAlpha(alpha: number): void {
    const planeVisible = this.planeVisible;
    this.transparent = alpha <= 0;
    this.applyPlaneVisibility(planeVisible);
  }

  /** Records the layout, draw order and micro transform the plane is placed by */
  protected recordPlacement(): void {
    this.placedSolverVersion = this.solverWrapper.version;
    this.placedX = this.x;
    this.placedY = this.y;
    this.placedWidth = this.width;
    this.placedHeight = this.height;
    this.placedOrderVersion = this.orderWrapper.version;
    this.placedMicroVersion = this.micro.version;
  }

  /**
   * Replaces the plane with one drawn by another shader source, keeping the visibility,
   * transparency, blend, color adjustment and mask of the element.
   */
  protected recreatePlane(
    source: string,
    properties: Record<string, UIProperty>,
    transform: Matrix4,
  ): void {
    this.sceneWrapper.destroyPlane(this.planeHandler);
    this.planeHandler = this.createPlane(source, properties, transform);
    this.applyMask();
  }

  /** Writes the state of the element into its plane */
  protected override onSynchronize(): void {
    this.writePlane();
  }

  /**
   * Places the plane at the current depth before the programs are built. A plane keeps the depth
   * it was created at until its first frame, and elements created later may have shifted it.
   */
  protected override onCompile(): void {
    this.writePlane();
  }

  /**
   * Whether the solver moved or resized the element since the plane was last placed. If it did
   * not, the element is compared again only after another change of the layout.
   */
  private checkMoved(): boolean {
    const { version } = this.solverWrapper;
    if (version === this.placedSolverVersion) {
      return false;
    }
    if (
      this.x === this.placedX &&
      this.y === this.placedY &&
      this.width === this.placedWidth &&
      this.height === this.placedHeight
    ) {
      this.placedSolverVersion = version;
      return false;
    }
    return true;
  }

  /** Creates a plane with the visibility, transparency, blend and color adjustment of the element */
  private createPlane(
    source: string,
    properties: Record<string, UIProperty>,
    transform: Matrix4,
  ): number {
    return this.sceneWrapper.createPlane(
      source,
      properties,
      transform,
      this.planeVisible,
      this.transparencyModeInternal,
      blendModeToFactor(this.blendModeInternal),
      packHSL(this.hslValue, this.hueInternal, this.saturationInternal, this.lightnessInternal),
    );
  }

  /** Brings the mask and the transform of the plane up to date */
  private writePlane(): void {
    this.applyMask();
    this.setPlaneTransform();
  }

  /** @param previous Visibility the plane has now */
  private applyPlaneVisibility(previous: boolean): void {
    const visible = this.planeVisible;
    if (visible !== previous) {
      this.sceneWrapper.setVisibility(this.planeHandler, visible);
    }
  }

  private applyHSL(): void {
    this.sceneWrapper.setHSL(
      this.planeHandler,
      packHSL(this.hslValue, this.hueInternal, this.saturationInternal, this.lightnessInternal),
    );
  }

  /**
   * Brings the plane mask up to date, before the programs are built and every frame, since the mask
   * data follows the layout and micro transform of the mask source.
   */
  private applyMask(): void {
    const mask = this.mask;
    const planeChanged = this.appliedMaskHandler !== this.planeHandler;

    if (mask !== this.appliedMask || planeChanged) {
      this.appliedMask = mask;
      this.appliedMaskHandler = this.planeHandler;
      this.appliedMaskVersion = -1;
      if (mask === null) {
        this.sceneWrapper.setMask(this.planeHandler, null);
        return;
      }
    }

    if (mask !== null) {
      mask.resolve();
      if (mask.version !== this.appliedMaskVersion) {
        this.sceneWrapper.setMask(this.planeHandler, mask);
        this.appliedMaskVersion = mask.version;
      }
    }
  }
}

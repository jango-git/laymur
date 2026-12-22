import type { Matrix3, Vector2 } from "three";
import { MathUtils } from "three";

import type { UILayer } from "../../layers/UILayer/UILayer.js";
import { assertValidNumber } from "../../miscellaneous/asserts.js";
import type { UIColorConfig } from "../../miscellaneous/color/UIColor.Internal.js";
import { UIColor } from "../../miscellaneous/color/UIColor.js";
import { computeTrimmedTransformMatrix, scaleTrim } from "../../miscellaneous/computeTransform.js";
import type { UIProperty } from "../../miscellaneous/generic-plane/shared.js";
import type { UIProgressMaskFunction } from "../../miscellaneous/mask-function/UIProgressMaskFunction.js";
import { UIProgressMaskFunctionDirectional } from "../../miscellaneous/mask-function/UIProgressMaskFunctionDirectional.js";
import type { UITextureConfig } from "../../miscellaneous/texture/UITextureView.Internal.js";
import { UITextureView } from "../../miscellaneous/texture/UITextureView.js";
import source from "../../shaders/UIProgress.js";
import { UIElement } from "../UIElement/UIElement.js";
import type { UIProgressOptions } from "./UIProgress.Internal.js";
import { PROGRESS_DEFAULT_VALUE } from "./UIProgress.Internal.js";

/** Progress bar with customizable fill direction */
export class UIProgress extends UIElement {
  public readonly texture: UITextureView;

  private readonly colorInternal: UIColor;
  private readonly textureTransform: Matrix3;
  private appliedColorVersion = 0;
  private appliedTextureVersion = 0;
  private appliedUVTransformVersion = 0;
  private appliedTrimVersion = 0;
  private appliedMaskFunctionVersion = 0;
  private readonly textureResolution: Vector2;

  private maskFunctionInternal: UIProgressMaskFunction;
  private progressInternal: number;
  private progressDirty = false;
  private textureResolutionDirty = false;

  /** Width and height default to the size of the texture */
  constructor(layer: UILayer, texture: UITextureConfig, options: Partial<UIProgressOptions> = {}) {
    if (process.env.NODE_ENV !== "production" && options.progress !== undefined) {
      assertValidNumber(options.progress, "UIProgress.constructor.options.progress");
    }

    const color = new UIColor(options.color);
    const textureView = new UITextureView(texture);
    const textureTransform = textureView.calculateUVTransform();
    const textureResolution = textureView.getResolution();

    /* Copied, since the caller may pass the same options to several elements */
    options = {
      ...options,
      width: options.width ?? textureView.width,
      height: options.height ?? textureView.height,
    };

    const progress = MathUtils.clamp(options.progress ?? PROGRESS_DEFAULT_VALUE, 0, 1);

    const maskFunction = options.maskFunction ?? new UIProgressMaskFunctionDirectional();

    super(
      layer,
      maskFunction.source + source,
      {
        texture: textureView.texture,
        textureTransform,
        textureResolution,
        color,
        progress,
        ...maskFunction.enumerateProperties(),
      },
      options,
    );

    this.texture = textureView;
    this.textureTransform = textureTransform;
    this.textureResolution = textureResolution;
    this.colorInternal = color;
    this.applyColorAlpha(color.a);
    this.progressInternal = progress;
    this.maskFunctionInternal = maskFunction;

    this.texture.signalDimensionsChanged.on(this.onTextureDimensionsChanged);
  }

  /** Multiplicative tint. Alpha channel controls opacity. */
  public get color(): UIColor {
    return this.colorInternal;
  }

  /** Function controlling fill direction and shape */
  public get maskFunction(): UIProgressMaskFunction {
    return this.maskFunctionInternal;
  }

  /** Progress from 0 (empty) to 1 (full). Values outside are clamped. */
  public get progress(): number {
    return this.progressInternal;
  }

  public set color(value: UIColorConfig) {
    this.colorInternal.set(value);
  }

  public set maskFunction(value: UIProgressMaskFunction) {
    if (this.maskFunctionInternal !== value) {
      this.maskFunctionInternal = value;
      this.rebuildPlane();
    }
  }

  public set progress(value: number) {
    assertValidNumber(value, "UIProgress.progress");
    value = MathUtils.clamp(value, 0, 1);
    if (this.progressInternal !== value) {
      this.progressInternal = value;
      this.progressDirty = true;
    }
  }

  protected override destroyInternal(): void {
    this.texture.signalDimensionsChanged.off(this.onTextureDimensionsChanged);
    super.destroyInternal();
  }

  protected override setPlaneTransform(): void {
    let properties: Record<string, UIProperty> | undefined;

    if (this.colorInternal.version !== this.appliedColorVersion) {
      properties ??= {};
      properties["color"] = this.colorInternal;
      this.appliedColorVersion = this.colorInternal.version;
      this.applyColorAlpha(this.colorInternal.a);
    }

    if (this.texture.textureVersion !== this.appliedTextureVersion) {
      properties ??= {};
      properties["texture"] = this.texture.texture;
      this.appliedTextureVersion = this.texture.textureVersion;
    }

    if (this.texture.uvTransformVersion !== this.appliedUVTransformVersion) {
      properties ??= {};
      properties["textureTransform"] = this.texture.calculateUVTransform(this.textureTransform);
      this.appliedUVTransformVersion = this.texture.uvTransformVersion;
    }

    if (this.progressDirty) {
      properties ??= {};
      properties["progress"] = this.progressInternal;
      this.progressDirty = false;
    }

    if (this.textureResolutionDirty) {
      properties ??= {};
      properties["textureResolution"] = this.texture.getResolution(this.textureResolution);
      this.textureResolutionDirty = false;
    }

    if (this.maskFunction.version !== this.appliedMaskFunctionVersion) {
      properties ??= {};
      const maskProperties = this.maskFunction.enumerateProperties();
      for (const key in maskProperties) {
        properties[key] = maskProperties[key];
      }
      this.appliedMaskFunctionVersion = this.maskFunction.version;
    }

    if (properties) {
      this.sceneWrapper.setProperties(this.planeHandler, properties);
    }

    const transformChanged =
      this.texture.trimVersion !== this.appliedTrimVersion || this.placementChanged;

    if (transformChanged) {
      const micro = this.micro;
      const textureTrim = scaleTrim(
        this.texture.trim,
        this.width,
        this.height,
        this.texture.width,
        this.texture.height,
      );

      this.sceneWrapper.setTransform(
        this.planeHandler,
        computeTrimmedTransformMatrix(
          this.x,
          this.y,
          this.width,
          this.height,
          this.renderDepth,
          micro.x,
          micro.y,
          micro.anchorX,
          micro.anchorY,
          micro.scaleX,
          micro.scaleY,
          micro.rotation,
          micro.anchorMode,
          textureTrim.left,
          textureTrim.right,
          textureTrim.top,
          textureTrim.bottom,
        ),
      );
      this.appliedTrimVersion = this.texture.trimVersion;
      this.recordPlacement();
    }
  }

  private readonly onTextureDimensionsChanged = (width: number, height: number): void => {
    /* The resolution follows the texture even when constraints hold the element at its size */
    this.textureResolutionDirty = true;
    if (this.width !== width || this.height !== height) {
      this.width = width;
      this.height = height;
    }
  };

  private rebuildPlane(): void {
    const micro = this.micro;
    const textureTrim = scaleTrim(
      this.texture.trim,
      this.width,
      this.height,
      this.texture.width,
      this.texture.height,
    );

    this.recreatePlane(
      this.maskFunctionInternal.source + source,
      {
        texture: this.texture.texture,
        textureTransform: this.texture.calculateUVTransform(this.textureTransform),
        textureResolution: this.texture.getResolution(this.textureResolution),
        color: this.colorInternal,
        progress: this.progressInternal,
        ...this.maskFunctionInternal.enumerateProperties(),
      },
      computeTrimmedTransformMatrix(
        this.x,
        this.y,
        this.width,
        this.height,
        this.renderDepth,
        micro.x,
        micro.y,
        micro.anchorX,
        micro.anchorY,
        micro.scaleX,
        micro.scaleY,
        micro.rotation,
        micro.anchorMode,
        textureTrim.left,
        textureTrim.right,
        textureTrim.top,
        textureTrim.bottom,
      ),
    );

    this.appliedColorVersion = this.colorInternal.version;
    this.applyColorAlpha(this.colorInternal.a);
    this.appliedTextureVersion = this.texture.textureVersion;
    this.appliedUVTransformVersion = this.texture.uvTransformVersion;
    this.appliedTrimVersion = this.texture.trimVersion;
    this.progressDirty = false;
    this.textureResolutionDirty = false;
    this.appliedMaskFunctionVersion = this.maskFunctionInternal.version;
    this.recordPlacement();
  }
}

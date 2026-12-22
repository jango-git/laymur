import type { Matrix3 } from "three";
import { Vector4 } from "three";

import type { UILayer } from "../../layers/UILayer/UILayer.js";
import type { UIColorConfig } from "../../miscellaneous/color/UIColor.Internal.js";
import { UIColor } from "../../miscellaneous/color/UIColor.js";
import { computeTrimmedTransformMatrix } from "../../miscellaneous/computeTransform.js";
import type { UIProperty } from "../../miscellaneous/generic-plane/shared.js";
import type { UIInsetsConfig } from "../../miscellaneous/insets/UIInsets.Internal.js";
import { UIInsets } from "../../miscellaneous/insets/UIInsets.js";
import type { UITextureConfig } from "../../miscellaneous/texture/UITextureView.Internal.js";
import { UITextureView } from "../../miscellaneous/texture/UITextureView.js";
import source from "../../shaders/UINineSlice.js";
import { UIElement } from "../UIElement/UIElement.js";
import type { UINineSliceOptions } from "./UINineSlice.Internal.js";
import {
  NINE_SLICE_DEFAULT_BORDER,
  NINE_SLICE_DEFAULT_REGION_MODE,
  UINineSliceRegionMode,
} from "./UINineSlice.Internal.js";

/** Scalable textured image preserving border regions */
export class UINineSlice extends UIElement {
  public readonly texture: UITextureView;

  private readonly colorInternal: UIColor;
  private readonly sliceBordersInternal: UIInsets;
  private readonly sliceRegionsInternal: UIInsets;
  private regionModeInternal: UINineSliceRegionMode;
  private regionModeDirty = true;

  private readonly textureTransform: Matrix3;
  private appliedColorVersion = 0;
  private appliedTextureVersion = 0;
  private appliedUVTransformVersion = 0;
  private appliedTrimVersion = 0;
  private appliedSliceBordersVersion = 0;
  private appliedSliceRegionsVersion = 0;
  private readonly sliceBordersVector = new Vector4();
  private readonly sliceRegionsVector = new Vector4();

  private lastElementWidth: number;
  private lastElementHeight: number;

  private textureDimensionsDirty = true;

  /** Width and height default to the size of the texture */
  constructor(layer: UILayer, texture: UITextureConfig, options: Partial<UINineSliceOptions> = {}) {
    const color = new UIColor(options.color);
    const textureView = new UITextureView(texture);
    const textureTransform = textureView.calculateUVTransform();

    /* Copied, since the caller may pass the same options to several elements */
    options = {
      ...options,
      width: options.width ?? textureView.width,
      height: options.height ?? textureView.height,
    };

    const sliceBorders = new UIInsets(options.sliceBorders ?? NINE_SLICE_DEFAULT_BORDER);
    const sliceRegions = new UIInsets(options.sliceRegions ?? NINE_SLICE_DEFAULT_BORDER);

    const regionMode = options.regionMode ?? NINE_SLICE_DEFAULT_REGION_MODE;

    const sliceBordersVector = new Vector4();
    const sliceRegionsVector = new Vector4();

    super(
      layer,
      source,
      {
        texture: textureView.texture,
        textureTransform: textureTransform,
        color,
        sliceBorders: sliceBordersVector,
        sliceRegions: sliceRegionsVector,
      },
      options,
    );

    this.texture = textureView;
    this.textureTransform = textureTransform;
    this.colorInternal = color;
    this.applyColorAlpha(color.a);
    this.sliceBordersInternal = sliceBorders;
    this.sliceRegionsInternal = sliceRegions;
    this.regionModeInternal = regionMode;

    this.sliceBordersVector = sliceBordersVector;
    this.sliceRegionsVector = sliceRegionsVector;

    this.lastElementWidth = this.width;
    this.lastElementHeight = this.height;

    this.texture.signalDimensionsChanged.on(this.onTextureDimensionsChanged);
  }

  /** Multiplicative tint. Alpha channel controls opacity. */
  public get color(): UIColor {
    return this.colorInternal;
  }

  /** Controls how sliceRegions values are interpreted */
  public get regionMode(): UINineSliceRegionMode {
    return this.regionModeInternal;
  }

  /** Border size in normalized texture coordinates (0 to 1) */
  public get sliceBorders(): UIInsets {
    return this.sliceBordersInternal;
  }

  /** Region size. Interpretation depends on regionMode. */
  public get sliceRegions(): UIInsets {
    return this.sliceRegionsInternal;
  }

  public set color(value: UIColorConfig) {
    this.colorInternal.set(value);
  }

  public set regionMode(value: UINineSliceRegionMode) {
    if (this.regionModeInternal !== value) {
      this.regionModeInternal = value;
      this.regionModeDirty = true;
    }
  }

  public set sliceBorders(value: UIInsetsConfig) {
    this.sliceBordersInternal.set(value);
  }

  public set sliceRegions(value: UIInsetsConfig) {
    this.sliceRegionsInternal.set(value);
  }

  protected override destroyInternal(): void {
    this.texture.signalDimensionsChanged.off(this.onTextureDimensionsChanged);
    super.destroyInternal();
  }

  protected override setPlaneTransform(): void {
    let properties: Record<string, UIProperty> | undefined;

    const sliceBordersDirty =
      this.textureDimensionsDirty ||
      this.sliceBordersInternal.version !== this.appliedSliceBordersVersion ||
      this.texture.trimVersion !== this.appliedTrimVersion;

    if (sliceBordersDirty) {
      properties ??= {};
      properties["sliceBorders"] = this.calculateSliceBordersForShader(this.sliceBordersVector);
      this.appliedSliceBordersVersion = this.sliceBordersInternal.version;
      this.textureDimensionsDirty = false;
    }

    const sliceRegionsDirty =
      this.sliceRegionsInternal.version !== this.appliedSliceRegionsVersion ||
      this.regionModeDirty ||
      (this.regionModeInternal === UINineSliceRegionMode.WORLD &&
        this.consumeElementDimensionsChange());

    if (sliceRegionsDirty) {
      properties ??= {};
      properties["sliceRegions"] = this.calculateSliceRegionsForShader(this.sliceRegionsVector);
      this.appliedSliceRegionsVersion = this.sliceRegionsInternal.version;
      this.regionModeDirty = false;
      this.setElementDimensionsDirtyFalse();
    }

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

    if (properties) {
      this.sceneWrapper.setProperties(this.planeHandler, properties);
    }

    const transformChanged =
      this.texture.trimVersion !== this.appliedTrimVersion || this.placementChanged;

    if (transformChanged) {
      const micro = this.micro;
      const textureTrim = this.texture.trim;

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

  private calculateSliceBordersForShader(result: Vector4): Vector4 {
    const sourceWidth = this.texture.width;
    const sourceHeight = this.texture.height;
    const trim = this.texture.trim;

    const trimmedWidth = sourceWidth - trim.left - trim.right;
    const trimmedHeight = sourceHeight - trim.top - trim.bottom;

    const trimNLeft = trim.left / sourceWidth;
    const trimNRight = trim.right / sourceWidth;
    const trimNTop = trim.top / sourceHeight;
    const trimNBottom = trim.bottom / sourceHeight;

    const trimmedWidthNorm = trimmedWidth / sourceWidth;
    const trimmedHeightNorm = trimmedHeight / sourceHeight;

    const srcLeft = this.sliceBordersInternal.left;
    const srcRight = this.sliceBordersInternal.right;
    const srcTop = this.sliceBordersInternal.top;
    const srcBottom = this.sliceBordersInternal.bottom;

    const left = Math.max(0, srcLeft - trimNLeft) / trimmedWidthNorm;
    const right = Math.max(0, srcRight - trimNRight) / trimmedWidthNorm;
    const top = Math.max(0, srcTop - trimNTop) / trimmedHeightNorm;
    const bottom = Math.max(0, srcBottom - trimNBottom) / trimmedHeightNorm;

    return result.set(Math.min(1, left), Math.min(1, right), Math.min(1, top), Math.min(1, bottom));
  }

  private calculateSliceRegionsForShader(result: Vector4): Vector4 {
    if (this.regionModeInternal === UINineSliceRegionMode.NORMALIZED) {
      return result.set(
        this.sliceRegionsInternal.left,
        this.sliceRegionsInternal.right,
        this.sliceRegionsInternal.top,
        this.sliceRegionsInternal.bottom,
      );
    }

    const width = this.width;
    const height = this.height;

    return result.set(
      this.sliceRegionsInternal.left / width,
      this.sliceRegionsInternal.right / width,
      this.sliceRegionsInternal.top / height,
      this.sliceRegionsInternal.bottom / height,
    );
  }

  private consumeElementDimensionsChange(): boolean {
    return (
      this.consumeLayoutChange() &&
      (this.lastElementWidth !== Math.round(this.width) ||
        this.lastElementHeight !== Math.round(this.height))
    );
  }

  private setElementDimensionsDirtyFalse(): void {
    this.lastElementWidth = Math.round(this.width);
    this.lastElementHeight = Math.round(this.height);
  }

  private readonly onTextureDimensionsChanged = (): void => {
    this.textureDimensionsDirty = true;
  };
}

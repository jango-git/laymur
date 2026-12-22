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
import { computeNineSliceGeometry } from "./UINineSlice.Geometry.js";
import type { UINineSliceOptions, UINineSliceRegionMode } from "./UINineSlice.Internal.js";
import {
  NINE_SLICE_DEFAULT_BORDER,
  NINE_SLICE_DEFAULT_REGION_MODE,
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
  /** Slice sizes the plane was last given */
  private readonly sliceBordersVector: Vector4;
  private readonly sliceRegionsVector: Vector4;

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

  /** Whether anything the slices or the place of the plane depend on changed */
  private get geometryChanged(): boolean {
    return (
      this.placementChanged ||
      this.regionModeDirty ||
      this.sliceBordersInternal.version !== this.appliedSliceBordersVersion ||
      this.sliceRegionsInternal.version !== this.appliedSliceRegionsVersion ||
      this.texture.trimVersion !== this.appliedTrimVersion ||
      this.texture.uvTransformVersion !== this.appliedUVTransformVersion
    );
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

  protected override setPlaneTransform(): void {
    let properties: Record<string, UIProperty> | undefined;

    if (this.geometryChanged) {
      properties = this.applyGeometry();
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
  }

  /**
   * Places the plane and computes its slices from one geometry
   * @returns Slice properties that changed, undefined when none did
   */
  private applyGeometry(): Record<string, UIProperty> | undefined {
    const width = this.width;
    const height = this.height;
    const micro = this.micro;
    const { trim, borders, regions } = computeNineSliceGeometry(
      this.texture,
      this.sliceBordersInternal,
      this.sliceRegionsInternal,
      this.regionModeInternal,
      width,
      height,
    );

    this.sceneWrapper.setTransform(
      this.planeHandler,
      computeTrimmedTransformMatrix(
        this.x,
        this.y,
        width,
        height,
        this.renderDepth,
        micro.x,
        micro.y,
        micro.anchorX,
        micro.anchorY,
        micro.scaleX,
        micro.scaleY,
        micro.rotation,
        micro.anchorMode,
        trim.left,
        trim.right,
        trim.top,
        trim.bottom,
      ),
    );

    let properties: Record<string, UIProperty> | undefined;
    if (!this.sliceBordersVector.equals(borders)) {
      properties ??= {};
      properties["sliceBorders"] = this.sliceBordersVector.copy(borders);
    }
    if (!this.sliceRegionsVector.equals(regions)) {
      properties ??= {};
      properties["sliceRegions"] = this.sliceRegionsVector.copy(regions);
    }

    this.appliedSliceBordersVersion = this.sliceBordersInternal.version;
    this.appliedSliceRegionsVersion = this.sliceRegionsInternal.version;
    this.appliedTrimVersion = this.texture.trimVersion;
    this.regionModeDirty = false;
    this.recordPlacement();
    return properties;
  }
}

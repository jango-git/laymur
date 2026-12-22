import type { FerrsignView1 } from "ferrsign";
import { Ferrsign1 } from "ferrsign";
import type { Matrix3 } from "three";

import type { UILayer } from "../../layers/UILayer/UILayer.js";
import type { UIColorConfig } from "../../miscellaneous/color/UIColor.Internal.js";
import { UIColor } from "../../miscellaneous/color/UIColor.js";
import { computeTrimmedTransformMatrix, scaleTrim } from "../../miscellaneous/computeTransform.js";
import type { UIProperty } from "../../miscellaneous/generic-plane/shared.js";
import type { UIContentAspectElement } from "../../miscellaneous/shared.js";
import type { UITextureConfig } from "../../miscellaneous/texture/UITextureView.Internal.js";
import { UITextureView } from "../../miscellaneous/texture/UITextureView.js";
import source from "../../shaders/UIImage.js";
import { UIElement } from "../UIElement/UIElement.js";
import type { UIImageOptions } from "./UIImage.Internal.js";

/** Textured image element */
export class UIImage extends UIElement implements UIContentAspectElement {
  public readonly texture: UITextureView;

  private readonly colorInternal: UIColor;
  private readonly textureTransform: Matrix3;
  private appliedColorVersion = 0;
  private appliedTextureVersion = 0;
  private appliedUVTransformVersion = 0;
  private appliedTrimVersion = 0;
  private readonly signalContentAspectChangedInternal = new Ferrsign1<number>();

  /** Width and height default to the size of the texture */
  constructor(layer: UILayer, texture: UITextureConfig, options: Partial<UIImageOptions> = {}) {
    const color = new UIColor(options.color);
    const textureView = new UITextureView(texture);
    const textureTransform = textureView.calculateUVTransform();

    /* Copied, since the caller may pass the same options to several elements */
    options = {
      ...options,
      width: options.width ?? textureView.width,
      height: options.height ?? textureView.height,
    };

    super(
      layer,
      source,
      {
        texture: textureView.texture,
        textureTransform: textureTransform,
        color,
      },
      options,
    );

    this.texture = textureView;
    this.textureTransform = textureTransform;
    this.colorInternal = color;
    this.applyColorAlpha(color.a);

    this.texture.signalDimensionsChanged.on(this.onTextureDimensionsChanged);
  }

  /** Multiplicative tint. Alpha channel controls opacity. */
  public get color(): UIColor {
    return this.colorInternal;
  }

  /**
   * Aspect of the texture. A `UIAspectConstraint` created without an aspect follows it when the
   * texture changes size.
   */
  public get contentAspect(): number {
    return this.texture.width / this.texture.height;
  }

  /** Signal fired with the new aspect when the texture changes size */
  public get signalContentAspectChanged(): FerrsignView1<number> {
    return this.signalContentAspectChangedInternal;
  }

  public set color(value: UIColorConfig) {
    this.colorInternal.set(value);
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
    this.width = width;
    this.height = height;
    this.signalContentAspectChangedInternal.emit(width / height);
  };
}

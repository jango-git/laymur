import type { Object3D } from "three";
import { Group, Matrix4 } from "three";

import type {
  HSLAdjustment,
  PlaneLayerOutput,
  PlaneMask,
  UIProperty,
} from "../../miscellaneous/generic-plane/shared.js";
import { UIPlaneRegistry } from "../../miscellaneous/generic-plane/UIGenericPlaneRegistry/UIGenericPlaneRegistry.js";
import type { UIColorOutput } from "../../miscellaneous/UIColorOutput.js";
import type { UITransparencyMode } from "../../miscellaneous/UITransparencyMode.js";
import type { UISceneWrapperView } from "./UISceneWrapper.Internal.js";

/**
 * Content of a layer, its planes and objects under one group, in layer units, with what they
 * share. The output of the layer decides where the group is drawn.
 */
export class UISceneWrapper implements UISceneWrapperView {
  public readonly colorOutput: UIColorOutput;
  public readonly contentInverse = new Matrix4();

  private readonly contentInternal = new Group();
  private readonly planeRegistry: UIPlaneRegistry;
  private readonly planeOutputInternal: PlaneLayerOutput;

  /** Changes the plane registry does not see: custom objects, opacity and invalidations */
  private ownVersion = 0;

  /** @param colorOutput Color the layer writes */
  constructor(colorOutput: UIColorOutput) {
    this.colorOutput = colorOutput;
    this.contentInternal.matrixAutoUpdate = false;
    this.planeOutputInternal = { colorOutput, opacity: { value: 1 } };
    this.planeRegistry = new UIPlaneRegistry(this.contentInternal, this.planeOutputInternal);
  }

  public get content(): Object3D {
    return this.contentInternal;
  }

  public get opacity(): number {
    return this.planeOutputInternal.opacity.value;
  }

  public get planeOutput(): PlaneLayerOutput {
    return this.planeOutputInternal;
  }

  /**
   * Grows with every change of the scene written through the wrapper, and with every
   * {@link invalidate}
   */
  public get version(): number {
    return this.ownVersion + this.planeRegistry.version;
  }

  /**
   * Sum of the versions of the textures sampled by the planes that are drawn, as of the last
   * flush. It changes when such a texture is uploaded again.
   */
  public get textureVersion(): number {
    return this.planeRegistry.textureVersion;
  }

  public createPlane(
    source: string,
    properties: Record<string, UIProperty>,
    transform: Matrix4,
    visibility: boolean,
    transparency: UITransparencyMode,
    blend: number,
    hsl: HSLAdjustment,
  ): number {
    return this.planeRegistry.createPlane(
      source,
      properties,
      transform,
      visibility,
      transparency,
      blend,
      hsl,
    );
  }

  public destroyPlane(handler: number): void {
    this.planeRegistry.destroyPlane(handler);
  }

  public setTransform(handler: number, transform: Matrix4): void {
    this.planeRegistry.setTransform(handler, transform);
  }

  public setProperties(handler: number, properties: Record<string, UIProperty>): void {
    this.planeRegistry.setProperties(handler, properties);
  }

  public setVisibility(handler: number, visible: boolean): void {
    this.planeRegistry.setVisibility(handler, visible);
  }

  public setTransparency(handler: number, transparency: UITransparencyMode): void {
    this.planeRegistry.setTransparency(handler, transparency);
  }

  public setBlend(handler: number, blend: number): void {
    this.planeRegistry.setBlend(handler, blend);
  }

  public setHSL(handler: number, hsl: HSLAdjustment): void {
    this.planeRegistry.setHSL(handler, hsl);
  }

  public setMask(handler: number, mask: Readonly<PlaneMask> | null): void {
    this.planeRegistry.setMask(handler, mask);
  }

  /** Adds an object drawn between planes by depth, on the same scale as plane depth */
  public insertOrderedObject(object: Object3D, depth: number): this {
    this.planeRegistry.insertOrderedObject(object, depth);
    return this;
  }

  public setOrderedObjectDepth(object: Object3D, depth: number): this {
    this.planeRegistry.setOrderedObjectDepth(object, depth);
    return this;
  }

  public removeOrderedObject(object: Object3D): this {
    this.planeRegistry.removeOrderedObject(object);
    return this;
  }

  public insertCustomObject(object: Object3D): this {
    this.ownVersion++;
    this.contentInternal.add(object);
    return this;
  }

  public removeCustomObject(object: Object3D): this {
    this.ownVersion++;
    this.contentInternal.remove(object);
    return this;
  }

  /** Updates the opacity every plane of the layer is drawn with */
  public setOpacity(value: number): void {
    if (value !== this.planeOutputInternal.opacity.value) {
      this.planeOutputInternal.opacity.value = value;
      this.ownVersion++;
    }
  }

  /** Counts a change of content the wrapper does not see, see `UILayer.invalidate` */
  public invalidate(): void {
    this.ownVersion++;
  }

  /** Applies the pending changes of the planes to the scene */
  public flush(): void {
    this.planeRegistry.flush();
  }

  /** Frees the GPU resources of all planes. Custom and ordered objects are left to their owners. */
  public destroy(): void {
    this.planeRegistry.destroy();
  }
}

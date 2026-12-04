import type { Matrix4, Object3D } from "three";

import type {
  HSLAdjustment,
  PlaneLayerOutput,
  PlaneMask,
  UIProperty,
} from "../../miscellaneous/generic-plane/shared.js";
import type { UIColorOutput } from "../../miscellaneous/UIColorOutput.js";
import type { UITransparencyMode } from "../../miscellaneous/UITransparencyMode.js";

export interface UISceneWrapperView {
  /**
   * Color the layer writes. Three.js materials of objects added here write linear color, so on
   * a layer writing `UIColorOutput.SRGB` they come out darker. Show such objects with
   * `UIObjectElement`, which converts them.
   */
  readonly colorOutput: UIColorOutput;

  /**
   * Parent of the planes and objects of the layer, in layer units. Its world matrix takes layer
   * coordinates to the world. It is the identity for a layer drawn with a camera of its own and
   * the place of the layer in the scene of the user for `UIWorldLayer`. The layer sets its
   * transform, so add objects through the methods below and leave the group itself as it is.
   */
  readonly content: Object3D;

  /**
   * Opacity of the layer, from 0 to 1. The planes of the layer apply it by themselves. Three.js
   * objects added here keep the opacity of their materials. Scale it yourself, or show the object
   * with `UIObjectElement`, which follows the layer.
   */
  readonly opacity: number;

  /**
   * Inverse of the world matrix of {@link content} as of the draw, taking the world back to layer
   * coordinates. It is the identity unless the layer is drawn into a scene of the user. Shaders
   * read it as a uniform value, so do not write it.
   * @internal
   */
  readonly contentInverse: Matrix4;

  /**
   * What the shaders laymur builds for the layer share, its opacity uniform included
   * @internal
   */
  readonly planeOutput: PlaneLayerOutput;

  createPlane(
    source: string,
    properties: Record<string, UIProperty>,
    transform: Matrix4,
    visibility: boolean,
    transparency: UITransparencyMode,
    blend: number,
    hsl: HSLAdjustment,
  ): number;
  destroyPlane(handler: number): void;

  setTransform(handler: number, transform: Matrix4): void;
  setProperties(handler: number, properties: Record<string, UIProperty>): void;
  setVisibility(handler: number, visible: boolean): void;
  setTransparency(handler: number, transparency: UITransparencyMode): void;
  setBlend(handler: number, blend: number): void;
  setHSL(handler: number, hsl: HSLAdjustment): void;
  /** Mask of the plane, see UIMask.Internal.ts, or null to remove it */
  setMask(handler: number, mask: Readonly<PlaneMask> | null): void;

  /**
   * Adds an object drawn between the planes at the depth of its element, see
   * `UIGenericPlaneRegistry.insertOrderedObject`
   * @internal
   */
  insertOrderedObject(object: Object3D, depth: number): void;
  /** @internal */
  setOrderedObjectDepth(object: Object3D, depth: number): void;
  /** @internal */
  removeOrderedObject(object: Object3D): void;

  /**
   * Adds an object to the content, outside the draw order of the elements. Three.js sorts it by
   * its own renderOrder. It is drawn as three.js draws it, see {@link colorOutput} and
   * {@link opacity}.
   */
  insertCustomObject(object: Object3D): void;
  removeCustomObject(object: Object3D): void;
}

import { Matrix4, Mesh, Plane, PlaneGeometry, Ray, Vector2, Vector3 } from "three";

import { assertValidPositiveNumber } from "../../miscellaneous/asserts.js";
import type { UILayerPlaneOptions } from "./UILayerPlane.Internal.js";
import { LAYER_PLANE_DEFAULT_WIDTH } from "./UILayerPlane.Internal.js";
import type { UITextureLayer } from "./UITextureLayer.js";
import { UITextureLayerMaterial } from "./UITextureLayerMaterial.js";

const TEMP_MATRIX = new Matrix4();
const TEMP_RAY = new Ray();
const TEMP_POINT = new Vector3();
const TEMP_UV = new Vector2();
const LOCAL_PLANE = new Plane(new Vector3(0, 0, 1), 0);

/**
 * Plane showing a `UITextureLayer` in the scene, with `UITextureLayerMaterial`. Centered on its
 * origin in its XY plane, facing +Z, and resized with the layer. Hidden once the layer is
 * destroyed.
 */
export class UILayerPlane extends Mesh<PlaneGeometry, UITextureLayerMaterial> {
  /** Layer shown by the plane */
  public readonly layer: UITextureLayer;
  private widthInternal: number;

  constructor(layer: UITextureLayer, options?: Partial<UILayerPlaneOptions>) {
    const width = options?.width ?? LAYER_PLANE_DEFAULT_WIDTH;
    assertValidPositiveNumber(width, "UILayerPlane.constructor.options.width");
    super(
      new PlaneGeometry(width, (width * layer.height) / layer.width),
      new UITextureLayerMaterial(layer),
    );
    this.layer = layer;
    this.widthInternal = width;
    layer.signalResized.on(this.handleResized);
    layer.signalDestroyed.on(this.handleLayerDestroyed);
  }

  /** Width in scene units */
  public get width(): number {
    return this.widthInternal;
  }

  /** Height in scene units, following the aspect of the layer */
  public get height(): number {
    return (this.widthInternal * this.layer.height) / this.layer.width;
  }

  /** Updates the width in scene units */
  public set width(value: number) {
    assertValidPositiveNumber(value, "UILayerPlane.width");
    if (value !== this.widthInternal) {
      this.widthInternal = value;
      this.rebuildGeometry();
    }
  }

  /**
   * Intersects a ray with the infinite plane the layer lies in, as for a drag that leaves the
   * layer. Uses the world matrix as last updated, by a render or `updateMatrixWorld`.
   * @param ray Ray in world space
   * @param result Reusable vector instance
   * @returns Layer coordinates of the intersection, outside the layer bounds if it misses the
   *   layer; null if the ray is parallel to the plane or points away from it
   */
  public intersectRay(ray: Ray, result = new Vector2()): Vector2 | null {
    TEMP_MATRIX.copy(this.matrixWorld).invert();
    const point = TEMP_RAY.copy(ray)
      .applyMatrix4(TEMP_MATRIX)
      .intersectPlane(LOCAL_PLANE, TEMP_POINT);
    if (point === null) {
      return null;
    }
    TEMP_UV.set(point.x / this.widthInternal + 0.5, point.y / this.height + 0.5);
    return this.layer.projectUV(TEMP_UV, result);
  }

  /** Stops following the layer and frees the geometry and the material */
  public destroy(): void {
    this.unsubscribe();
    this.geometry.dispose();
    this.material.dispose();
  }

  private rebuildGeometry(): void {
    this.geometry.dispose();
    this.geometry = new PlaneGeometry(this.widthInternal, this.height);
  }

  private unsubscribe(): void {
    this.layer.signalResized.off(this.handleResized);
    this.layer.signalDestroyed.off(this.handleLayerDestroyed);
  }

  private readonly handleResized = (): void => {
    this.rebuildGeometry();
  };

  private readonly handleLayerDestroyed = (): void => {
    this.unsubscribe();
  };
}

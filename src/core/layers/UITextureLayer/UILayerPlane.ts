import type { FerrsignView1 } from "ferrsign";
import { Ferrsign1 } from "ferrsign";
import type { Ray } from "three";
import { Mesh, PlaneGeometry, Vector2 } from "three";

import { assertValidPositiveNumber } from "../../miscellaneous/asserts.js";
import { intersectLayerPlane } from "../../miscellaneous/layerPlane.js";
import type { UILayerPlaneOptions } from "./UILayerPlane.Internal.js";
import { LAYER_PLANE_DEFAULT_WIDTH } from "./UILayerPlane.Internal.js";
import type { UITextureLayer } from "./UITextureLayer.js";
import { UITextureLayerMaterial } from "./UITextureLayerMaterial.js";

/**
 * Plane showing a `UITextureLayer` in the scene, with `UITextureLayerMaterial`. Centered on its
 * origin in its XY plane, facing +Z, and resized with the layer. Hidden once the layer is
 * destroyed. For the pointer events of the page, see `UIScenePointerInput`.
 */
export class UILayerPlane extends Mesh<PlaneGeometry, UITextureLayerMaterial> {
  public readonly layer: UITextureLayer;
  private widthInternal: number;
  /** Whether the plane follows the layer. It stops once either is destroyed. */
  private subscribed = true;
  private destroyedInternal = false;
  private readonly signalDestroyedInternal = new Ferrsign1<UILayerPlane>();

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

  /** Whether {@link destroy} was called */
  public get destroyed(): boolean {
    return this.destroyedInternal;
  }

  /** Signal fired once the plane is destroyed */
  public get signalDestroyed(): FerrsignView1<UILayerPlane> {
    return this.signalDestroyedInternal;
  }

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
   * @param result Vector to write into
   * @returns Layer coordinates of the intersection, outside the layer bounds if it misses the
   *   layer, or null if the ray is parallel to the plane or points away from it
   */
  public intersectRay(ray: Ray, result = new Vector2()): Vector2 | null {
    return intersectLayerPlane(
      this.matrixWorld,
      ray,
      this.widthInternal,
      this.height,
      this.layer.width,
      this.layer.height,
      result,
    );
  }

  /**
   * Stops following the layer and frees the geometry and the material. Does nothing if the plane
   * is already destroyed.
   */
  public destroy(): void {
    if (this.destroyedInternal) {
      return;
    }
    this.destroyedInternal = true;
    this.unsubscribe();
    this.geometry.dispose();
    this.material.dispose();
    this.signalDestroyedInternal.emit(this);
  }

  private rebuildGeometry(): void {
    this.geometry.dispose();
    this.geometry = new PlaneGeometry(this.widthInternal, this.height);
  }

  private unsubscribe(): void {
    if (!this.subscribed) {
      return;
    }
    this.subscribed = false;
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

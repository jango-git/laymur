import type { Group, Ray } from "three";
import { Vector2, Vector3 } from "three";

import { assertValidPositiveNumber } from "../../miscellaneous/asserts.js";
import { intersectLayerPlane } from "../../miscellaneous/layerPlane.js";
import type { Vector2Like } from "../../miscellaneous/math.js";
import { UIFixedSizeLayer } from "../UIFixedSizeLayer/UIFixedSizeLayer.js";
import { UIWorldOutput } from "../UILayerOutput/UIWorldOutput.js";
import type { UIWorldLayerOptions } from "./UIWorldLayer.Internal.js";
import {
  WORLD_LAYER_DEFAULT_PIXELS_PER_UNIT,
  WORLD_LAYER_DEFAULT_WORLD_WIDTH,
} from "./UIWorldLayer.Internal.js";

/**
 * Layer drawn straight into a scene of yours. Add {@link object} to the scene and place it. The
 * layer lies in the XY plane of the object, centered on its origin, facing +Z, `worldWidth` wide.
 * Its height in the scene follows the aspect of the layer.
 *
 * The elements are drawn by your render of the scene, with no texture of their own. They are
 * depth tested against the scene, so objects of the scene can stand between them. Nothing is
 * clipped at the layer bounds, and images keep their own resolution when seen up close. To draw
 * the layer into a texture instead, see `UITextureLayer`.
 *
 * Call {@link render} every frame before the scene is drawn, and {@link compile} once the object
 * is in the scene, so the programs are built for its lights and fog. For the pointer events of the
 * page, see `UIScenePointerInput`, or raycast the scene and pass the hits on with
 * {@link pressPointer} and the other pointer methods, see {@link intersectRay}.
 */
export class UIWorldLayer extends UIFixedSizeLayer {
  private readonly worldOutput: UIWorldOutput;

  constructor(options?: Partial<UIWorldLayerOptions>) {
    const worldWidth = options?.worldWidth ?? WORLD_LAYER_DEFAULT_WORLD_WIDTH;
    assertValidPositiveNumber(worldWidth, "UIWorldLayer.constructor.options.worldWidth");

    const output = new UIWorldOutput(worldWidth);
    super(options ?? {}, { output }, options?.pixelsPerUnit ?? WORLD_LAYER_DEFAULT_PIXELS_PER_UNIT);
    this.worldOutput = output;
  }

  /**
   * Object to add to the scene. Its transform places the layer. It stays in the scene, empty,
   * once the layer is destroyed, so remove it yourself.
   */
  public get object(): Group {
    return this.worldOutput.object;
  }

  /** Width in scene units */
  public get worldWidth(): number {
    return this.worldOutput.worldWidth;
  }

  /** Height in scene units, following the aspect of the layer */
  public get worldHeight(): number {
    return this.worldOutput.worldHeight;
  }

  public set worldWidth(value: number) {
    assertValidPositiveNumber(value, "UIWorldLayer.worldWidth");
    this.worldOutput.worldWidth = value;
  }

  /**
   * Intersects a ray with the infinite plane the layer lies in, as for a drag that leaves the
   * layer. Uses the world matrix of {@link object} as last updated, by a render or
   * `updateMatrixWorld`.
   * @param ray Ray in world space
   * @param result Vector to write into
   * @returns Layer coordinates of the intersection, outside the layer bounds if it misses the
   *   layer, or null if the ray is parallel to the plane or points away from it
   */
  public intersectRay(ray: Ray, result = new Vector2()): Vector2 | null {
    return intersectLayerPlane(
      this.object.matrixWorld,
      ray,
      this.worldWidth,
      this.worldHeight,
      this.width,
      this.height,
      result,
    );
  }

  /**
   * Converts layer coordinates to a point in world space, on the plane of the layer
   * @param result Vector to write into
   * @returns World position, using the world matrix of {@link object} as last updated
   */
  public projectLayerPosition(position: Vector2Like, result = new Vector3()): Vector3 {
    return result
      .set(
        (position.x / this.width - 0.5) * this.worldWidth,
        (position.y / this.height - 0.5) * this.worldHeight,
        0,
      )
      .applyMatrix4(this.object.matrixWorld);
  }

  /** Applies the pixels per unit asked for */
  protected override prepareOutput(): void {
    this.setPixelDensity(this.pixelsPerUnit);
  }
}

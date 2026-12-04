import type { Vector2 } from "three";
import { Matrix4, Plane, Ray, Vector3 } from "three";

const TEMP_INVERSE = new Matrix4();
const TEMP_RAY = new Ray();
const TEMP_POINT = new Vector3();
const LOCAL_PLANE = new Plane(new Vector3(0, 0, 1), 0);

/**
 * Intersects a ray with the infinite XY plane of an object showing a layer, centered on its
 * origin and facing +Z
 * @param ray Ray in world space
 * @param worldWidth Width of the layer in the plane, in scene units
 * @param worldHeight Height of the layer in the plane, in scene units
 * @param layerWidth Width of the layer in layer units
 * @param layerHeight Height of the layer in layer units
 * @returns The result, or null if the ray is parallel to the plane or points away from it
 */
export function intersectLayerPlane(
  matrixWorld: Matrix4,
  ray: Ray,
  worldWidth: number,
  worldHeight: number,
  layerWidth: number,
  layerHeight: number,
  result: Vector2,
): Vector2 | null {
  TEMP_INVERSE.copy(matrixWorld).invert();
  const point = TEMP_RAY.copy(ray)
    .applyMatrix4(TEMP_INVERSE)
    .intersectPlane(LOCAL_PLANE, TEMP_POINT);
  if (point === null) {
    return null;
  }
  return result.set(
    (point.x / worldWidth + 0.5) * layerWidth,
    (point.y / worldHeight + 0.5) * layerHeight,
  );
}

import type { InstancedBufferGeometry } from "three";
import { InstancedBufferAttribute } from "three";

/**
 * Replaces per-instance attributes of a geometry with larger ones holding the same values. The
 * GPU buffers of the replaced ones are freed, and the next draw uploads the new ones.
 * @param names Names of all per-instance attributes of the geometry
 * @param capacity Instances the new attributes hold
 */
export function growInstancedAttributes(
  geometry: InstancedBufferGeometry,
  names: readonly string[],
  capacity: number,
): void {
  geometry.dispose();

  for (const name of names) {
    const { array, itemSize, usage } = geometry.getAttribute(name) as InstancedBufferAttribute;
    const grownArray = new Float32Array(capacity * itemSize);
    grownArray.set(array);
    const grown = new InstancedBufferAttribute(grownArray, itemSize);
    grown.setUsage(usage);
    geometry.setAttribute(name, grown);
  }

  /* Three.js draws at most this many instances and keeps the value of the first draw */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- private three.js field
  (geometry as any)._maxInstanceCount = capacity;
}

import type { InstancedBufferAttribute } from "three";

import type { UIPropertyName } from "../../core/miscellaneous/generic-plane/shared.js";

/**
 * Base class for particle spawn modules.
 *
 * Spawn modules initialize particle properties when particles are created. Declare the
 * per-particle properties the module writes in `requiredProperties`, usually
 * `{ builtin: "Matrix4" }` (laid out by the BUILTIN_OFFSET_* constants), and fill them in `spawn`.
 */
export abstract class UISpawnModule<
  T extends Record<string, UIPropertyName> = Record<string, UIPropertyName>,
> {
  /** Per-particle properties the module writes, by name and type */
  public abstract readonly requiredProperties: T;
  /**
   * Initializes the particles in [instanceBegin, instanceEnd). They come zeroed, except builtin
   * scale 1 and lifetime 1 second, and with their seed set.
   * @param properties Per-particle buffers of the required properties
   * @param randomSalt Salt for `particleRandomStream` that keeps the random values of the module
   * independent of other modules, other instances of the same module included
   */
  public abstract spawn(
    properties: { [K in keyof T]: InstancedBufferAttribute },
    instanceBegin: number,
    instanceEnd: number,
    randomSalt: number,
  ): void;

  public destroy?(): void;
}

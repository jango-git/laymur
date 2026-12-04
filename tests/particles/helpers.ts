import { InstancedBufferAttribute } from "three";

import {
  BUILTIN_OFFSET_LIFETIME,
  BUILTIN_OFFSET_SCALE_X,
  BUILTIN_OFFSET_SCALE_Y,
  computeParticleSeed,
  writeParticleSeed,
} from "../../src/particles/miscellaneous/miscellaneous.js";

/** Number of floats of one particle in the builtin buffer */
export const BUILTIN_ITEM_SIZE = 16;

/** Salt a module gets from a test, when the test does not compare salts */
export const TEST_SALT = 0x200;

/**
 * Builtin buffer of `count` particles as the emitter hands it to spawn modules: zeroed, scale 1,
 * lifetime 1 second, and a seed per particle
 */
export function createBuiltin(count: number, emitterSeed = 1): InstancedBufferAttribute {
  const attribute = new InstancedBufferAttribute(
    new Float32Array(count * BUILTIN_ITEM_SIZE),
    BUILTIN_ITEM_SIZE,
  );
  const { array } = attribute;
  for (let index = 0; index < count; index++) {
    const itemOffset = index * BUILTIN_ITEM_SIZE;
    array[itemOffset + BUILTIN_OFFSET_SCALE_X] = 1;
    array[itemOffset + BUILTIN_OFFSET_SCALE_Y] = 1;
    array[itemOffset + BUILTIN_OFFSET_LIFETIME] = 1;
    writeParticleSeed(array, itemOffset, computeParticleSeed(emitterSeed, index));
  }
  return attribute;
}

export function readSlot(builtin: InstancedBufferAttribute, index: number, offset: number): number {
  return builtin.array[index * builtin.itemSize + offset];
}

export function writeSlot(
  builtin: InstancedBufferAttribute,
  index: number,
  offset: number,
  value: number,
): void {
  builtin.array[index * builtin.itemSize + offset] = value;
}

/** Values of a builtin slot of the particles in [0, count) */
export function readSlots(
  builtin: InstancedBufferAttribute,
  count: number,
  offset: number,
): number[] {
  const values: number[] = [];
  for (let index = 0; index < count; index++) {
    values.push(readSlot(builtin, index, offset));
  }
  return values;
}

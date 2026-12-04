import type { InstancedBufferAttribute } from "three";
import { MathUtils } from "three";

import { assertValidPositiveNumber } from "../../core/miscellaneous/asserts.js";
import type { UIAspectConfig, UIRange, UIRangeConfig } from "../miscellaneous/miscellaneous.js";
import {
  BUILTIN_OFFSET_SCALE_X,
  BUILTIN_OFFSET_SCALE_Y,
  particleRandom,
  particleRandomStream,
  resolveAspect,
  resolveUIRangeConfig,
} from "../miscellaneous/miscellaneous.js";
import { UISpawnModule } from "./UISpawnModule.js";

/**
 * Assigns each particle a scale picked uniformly from a range. The range sets the Y scale, and the
 * X scale is the Y scale times the aspect ratio.
 */
export class UISpawnRandomScale extends UISpawnModule<{ builtin: "Matrix4" }> {
  public requiredProperties = { builtin: "Matrix4" } as const;
  private scaleInternal: UIRange;
  private aspectInternal: number;

  /**
   * @param scale - Range of the Y scale
   * @param aspect - Width to height ratio, given as a number or taken from a texture
   */
  constructor(scale: UIRangeConfig = { min: 50, max: 100 }, aspect: UIAspectConfig = 1) {
    super();
    this.scaleInternal = resolveUIRangeConfig(scale);
    this.aspectInternal = resolveAspect(aspect);
    assertValidPositiveNumber(this.scaleInternal.min, "UISpawnRandomScale.constructor.scale.min");
    assertValidPositiveNumber(this.scaleInternal.max, "UISpawnRandomScale.constructor.scale.max");
    assertValidPositiveNumber(this.aspectInternal, "UISpawnRandomScale.constructor.aspect");
  }

  /** Range of the Y scale */
  public get scale(): UIRange {
    return this.scaleInternal;
  }

  /** Width/height aspect ratio */
  public get aspect(): number {
    return this.aspectInternal;
  }

  /** Range of the Y scale */
  public set scale(value: UIRangeConfig) {
    this.scaleInternal = resolveUIRangeConfig(value);
    assertValidPositiveNumber(this.scaleInternal.min, "UISpawnRandomScale.scale.min");
    assertValidPositiveNumber(this.scaleInternal.max, "UISpawnRandomScale.scale.max");
  }

  /** Width/height aspect ratio */
  public set aspect(value: UIAspectConfig) {
    this.aspectInternal = resolveAspect(value);
    assertValidPositiveNumber(this.aspectInternal, "UISpawnRandomScale.aspect");
  }

  public spawn(
    properties: { builtin: InstancedBufferAttribute },
    instanceBegin: number,
    instanceEnd: number,
    randomSalt: number,
  ): void {
    const { builtin } = properties;
    const { array, itemSize } = builtin;
    const { min: scaleMin, max: scaleMax } = this.scaleInternal;

    const scaleStream = particleRandomStream(randomSalt, 0);

    for (let i = instanceBegin; i < instanceEnd; i++) {
      const itemOffset = i * itemSize;
      const randomScale = MathUtils.lerp(
        scaleMin,
        scaleMax,
        particleRandom(array, itemOffset, scaleStream),
      );
      array[itemOffset + BUILTIN_OFFSET_SCALE_X] = randomScale * this.aspectInternal;
      array[itemOffset + BUILTIN_OFFSET_SCALE_Y] = randomScale;
    }

    builtin.needsUpdate = true;
  }
}

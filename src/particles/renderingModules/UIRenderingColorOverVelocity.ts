import type { DataTexture } from "three";

import type { UIColor } from "../../core/index.js";
import type { UIProperty, UIPropertyName } from "../../core/miscellaneous/generic-plane/shared.js";
import { buildGradientTexture } from "../miscellaneous/miscellaneous.js";
import { buildColorOverVelocitySource } from "../shaders/UIRenderingColorOverVelocity.js";
import { UIRenderingModule } from "./UIRenderingModule.js";

/**
 * Colors particles along a gradient by speed, from 0 to `maxVelocity`. Faster particles keep the
 * last color.
 */
export class UIRenderingColorOverVelocity extends UIRenderingModule {
  public override readonly requiredProperties: Record<string, UIPropertyName> = {
    builtin: "Matrix4",
  } as const;
  public readonly requiredUniforms: Record<string, UIProperty>;
  public readonly source: string;

  /**
   * @param colors - Gradient stops, evenly spaced from speed 0 to `maxVelocity`
   * @param maxVelocity - Speed that takes the last color, greater than 0
   */
  constructor(colors: UIColor[], maxVelocity: number) {
    super();

    if (colors.length === 0) {
      throw new Error(
        "UIRenderingColorOverVelocity.constructor.colors: colors array cannot be empty",
      );
    }

    if (maxVelocity <= 0) {
      throw new Error(
        `UIRenderingColorOverVelocity.constructor.maxVelocity: value must be greater than 0, got ${maxVelocity}`,
      );
    }

    this.requiredUniforms = { colorOverVelocityTexture: buildGradientTexture(colors) };
    this.source = buildColorOverVelocitySource(colors.length, maxVelocity);
  }

  public override destroy(): void {
    (this.requiredUniforms.colorOverVelocityTexture as DataTexture).dispose();
  }
}

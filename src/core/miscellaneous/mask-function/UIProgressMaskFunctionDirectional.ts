import { Vector2 } from "three";

import source from "../../shaders/UIProgressMaskFunctionDirectional.js";
import type { UIProperty } from "../generic-plane/shared.js";
import type { Vector2Like } from "../math.js";
import { EPSILON } from "../math.js";
import { UIProgressMaskFunction } from "./UIProgressMaskFunction.js";

/** Linear directional progress fill */
export class UIProgressMaskFunctionDirectional extends UIProgressMaskFunction {
  /** Fill direction, normalized before use */
  public readonly direction = new Vector2();
  private readonly cachedDirection = new Vector2();

  constructor(direction: Vector2Like = { x: 1, y: 0 }) {
    super(source);
    this.direction.set(direction.x, direction.y).normalize();
    this.cachedDirection.copy(this.direction);
  }

  /** Also grows when {@link direction} is changed in place */
  public override get version(): number {
    this.ensureDirectionNormalized();
    if (!this.cachedDirection.equals(this.direction)) {
      this.cachedDirection.copy(this.direction);
      this.markChanged();
    }
    return super.version;
  }

  public enumerateProperties(): Record<string, UIProperty> {
    this.ensureDirectionNormalized();
    return { direction: this.direction };
  }

  private ensureDirectionNormalized(): void {
    const squaredLength = this.direction.lengthSq();
    if (Math.abs(squaredLength) <= EPSILON) {
      this.direction.set(1, 0);
    } else if (Math.abs(squaredLength - 1) > EPSILON) {
      this.direction.divideScalar(Math.sqrt(squaredLength));
    }
  }
}

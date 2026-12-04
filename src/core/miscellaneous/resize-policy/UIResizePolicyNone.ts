import { assertValidPositiveNumber } from "../asserts.js";
import { UIResizePolicy } from "./UIResizePolicy.js";

/** One world unit per pixel */
export class UIResizePolicyNone extends UIResizePolicy {
  public calculateScale(width: number, height: number): number {
    assertValidPositiveNumber(width, "UIResizePolicyNone.calculateScale.width");
    assertValidPositiveNumber(height, "UIResizePolicyNone.calculateScale.height");
    return 1;
  }
}

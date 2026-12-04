import { assertValidPositiveNumber } from "../asserts.js";
import { UIResizePolicy } from "./UIResizePolicy.js";

/** Scales area so the rect covers it preserving proportions (like CSS object-fit: cover) */
export class UIResizePolicyCover extends UIResizePolicy {
  private rectWidthInternal: number;
  private rectHeightInternal: number;

  /**
   * @param rectWidth - Width of the rectangle in world units
   * @param rectHeight - Height of the rectangle in world units
   */
  constructor(rectWidth: number, rectHeight: number) {
    super();
    assertValidPositiveNumber(rectWidth, "UIResizePolicyCover.constructor.rectWidth");
    assertValidPositiveNumber(rectHeight, "UIResizePolicyCover.constructor.rectHeight");

    this.rectWidthInternal = rectWidth;
    this.rectHeightInternal = rectHeight;
  }

  /** Width of the rectangle in world units */
  public get rectWidth(): number {
    return this.rectWidthInternal;
  }

  /** Height of the rectangle in world units */
  public get rectHeight(): number {
    return this.rectHeightInternal;
  }

  /** Width of the rectangle in world units */
  public set rectWidth(value: number) {
    assertValidPositiveNumber(value, "UIResizePolicyCover.rectWidth");
    if (value !== this.rectWidthInternal) {
      this.rectWidthInternal = value;
      this.markChanged();
    }
  }

  /** Height of the rectangle in world units */
  public set rectHeight(value: number) {
    assertValidPositiveNumber(value, "UIResizePolicyCover.rectHeight");
    if (value !== this.rectHeightInternal) {
      this.rectHeightInternal = value;
      this.markChanged();
    }
  }

  public calculateScale(width: number, height: number): number {
    assertValidPositiveNumber(width, "UIResizePolicyCover.calculateScale.width");
    assertValidPositiveNumber(height, "UIResizePolicyCover.calculateScale.height");
    return Math.min(this.rectWidthInternal / width, this.rectHeightInternal / height);
  }
}

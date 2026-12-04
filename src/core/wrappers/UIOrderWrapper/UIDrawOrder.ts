import { assertValidNumber } from "../../miscellaneous/asserts.js";
import type { UIOrderWrapperView } from "./UIOrderWrapper.Internal.js";

/**
 * Entry of an element in the draw and input order of its layer
 * @internal
 */
export class UIDrawOrder {
  /** Handler of the entry in the order wrapper */
  public readonly handler: number;
  private readonly orderWrapper: UIOrderWrapperView;

  /**
   * @param zIndex Requested order, higher on top, a finite number, which elements check before
   *   they register with the layer
   */
  constructor(orderWrapper: UIOrderWrapperView, zIndex: number) {
    this.orderWrapper = orderWrapper;
    this.handler = orderWrapper.createEntry(zIndex);
  }

  /** Requested order, higher on top. Equal values keep the order of creation. */
  public get zIndex(): number {
    return this.orderWrapper.getZIndex(this.handler);
  }

  /** Unique depth among the entries of the layer, the rank of the entry in the order */
  public get depth(): number {
    return this.orderWrapper.getDepth(this.handler);
  }

  /**
   * @param subject Value name for error messages
   * @throws If the value is not a finite number
   */
  public setZIndex(value: number, subject: string): void {
    assertValidNumber(value, subject);
    this.orderWrapper.setZIndex(this.handler, value);
  }

  public destroy(): void {
    this.orderWrapper.destroyEntry(this.handler);
  }
}

import { Ferrsign1 } from "ferrsign";

import type { UIInputWrapper } from "../../wrappers/UIInputWrapper/UIInputWrapper.js";
import { UIAbandonedPointers } from "./UIAbandonedPointers.js";
import type { UILayerInputEventData } from "./UILayer.Internal.js";
import type { UILayer } from "./UILayer.js";

/**
 * Pointer input of a layer. Reports each event with the signals of the layer, then passes it on
 * to the elements. Presses the layer cancelled stay cancelled until they end, see
 * UIAbandonedPointers.
 * @internal
 */
export class UILayerInput {
  public readonly signalPressed = new Ferrsign1<UILayerInputEventData>();
  public readonly signalMoved = new Ferrsign1<UILayerInputEventData>();
  public readonly signalReleased = new Ferrsign1<UILayerInputEventData>();
  public readonly signalCancelled = new Ferrsign1<UILayerInputEventData>();

  private readonly abandonedPointers = new UIAbandonedPointers();

  /** @param acceptsInput Whether the layer takes input at the moment */
  constructor(
    private readonly layer: UILayer,
    private readonly inputWrapper: UIInputWrapper,
    private readonly acceptsInput: () => boolean,
  ) {}

  public press(x: number, y: number, identifier: number): void {
    this.abandonedPointers.acceptPress(identifier);
    if (this.report(this.signalPressed, x, y, identifier)) {
      this.inputWrapper.onPointerDown(x, y, identifier);
    }
  }

  public move(x: number, y: number, identifier: number, pressed: boolean): void {
    if (
      this.abandonedPointers.acceptMove(identifier, pressed) &&
      this.report(this.signalMoved, x, y, identifier)
    ) {
      this.inputWrapper.onPointerMove(x, y, identifier);
    }
  }

  public release(x: number, y: number, identifier: number, hovering: boolean): void {
    if (
      this.abandonedPointers.acceptEnd(identifier) &&
      this.report(this.signalReleased, x, y, identifier)
    ) {
      this.inputWrapper.onPointerUp(x, y, identifier, hovering);
    }
  }

  /**
   * Reported with the last known position. Does nothing for a pointer the layer does not know,
   * since no element can be tracking it. A pressed pointer stays cancelled until its press ends.
   */
  public cancel(identifier: number): void {
    if (!this.abandonedPointers.acceptEnd(identifier) || !this.acceptsInput()) {
      return;
    }
    const position = this.inputWrapper.getLastPosition(identifier);
    if (
      position === null ||
      !this.report(this.signalCancelled, position.x, position.y, identifier)
    ) {
      return;
    }
    if (this.inputWrapper.isPressed(identifier)) {
      this.abandonedPointers.abandon(identifier);
    }
    this.inputWrapper.onPointerCancel(identifier);
  }

  /**
   * Cancels every pressed and hovering pointer, each reported as by {@link cancel}, whether the
   * layer takes input or not. The pressed ones stay cancelled until they end.
   */
  public cancelAll(): void {
    this.inputWrapper.cancelPointers((x, y, identifier, pressed) => {
      if (pressed) {
        this.abandonedPointers.abandon(identifier);
      }
      this.signalCancelled.emit({ x, y, identifier, layer: this.layer });
    });
  }

  /** Forgets the cancelled presses */
  public clear(): void {
    this.abandonedPointers.clear();
  }

  /**
   * Fires a signal of the layer, if the layer takes input
   * @returns Whether the event goes on to the elements. A handler may have turned input off or
   *   destroyed the layer.
   */
  private report(
    signal: Ferrsign1<UILayerInputEventData>,
    x: number,
    y: number,
    identifier: number,
  ): boolean {
    if (!this.acceptsInput()) {
      return false;
    }
    signal.emit({ x, y, identifier, layer: this.layer });
    return this.acceptsInput();
  }
}

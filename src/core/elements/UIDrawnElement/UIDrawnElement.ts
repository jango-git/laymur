import type { UILayer } from "../../layers/UILayer/UILayer.js";
import { UILayerFrameListener } from "../../layers/UILayer/UILayerFrameListener.js";
import { UIMicro } from "../../miscellaneous/micro/UIMicro.js";
import { UIDummy } from "../UIDummy/UIDummy.js";
import type { UIDrawnElementOptions } from "./UIDrawnElement.Internal.js";

/**
 * Element that draws something at its place in the draw order: a plane, as `UIElement`, or an
 * object, as `UIObjectElement`. It is drawn with its micro transform and follows the frames of
 * its layer: {@link onUpdate}, then {@link onSynchronize}, and {@link onCompile} before the
 * programs are built.
 */
export abstract class UIDrawnElement extends UIDummy {
  /** Transforms that don't affect constraints */
  public readonly micro: UIMicro;

  private readonly frameListener: UILayerFrameListener;

  constructor(layer: UILayer, options: Partial<UIDrawnElementOptions> = {}) {
    super(layer, options);
    this.micro = new UIMicro(options.micro);
    this.frameListener = new UILayerFrameListener(layer, {
      update: (deltaTime): void => {
        this.onUpdate(deltaTime);
      },
      synchronize: (): void => {
        this.onSynchronize();
      },
      compile: (): void => {
        this.onCompile();
      },
    });
  }

  protected override destroyInternal(): void {
    this.frameListener.destroy();
    super.destroyInternal();
  }

  protected override getMicro(): UIMicro {
    return this.micro;
  }

  /**
   * Advances the state of the element in time, on `UILayer.signalUpdating`. The scene is written
   * later, in {@link onSynchronize}.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Overridden by elements that change over time
  protected onUpdate(deltaTime: number): void {}

  /**
   * Writes the state of the element into the scene of the layer, on
   * `UILayer.signalSynchronizing`, after every element and handler has changed its state for the
   * frame
   */
  protected abstract onSynchronize(): void;

  /**
   * Writes the state of the element into the scene before `UILayer.compile` builds the programs,
   * on `UILayer.signalCompiling`
   */
  protected abstract onCompile(): void;
}

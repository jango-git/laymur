import type { UILayer } from "./UILayer.js";

/** What an element does on the frame signals of its layer */
export interface UILayerFrameHandlers {
  /** On `UILayer.signalUpdating` */
  update(deltaTime: number): void;
  /** On `UILayer.signalSynchronizing` */
  synchronize(): void;
  /** On `UILayer.signalCompiling` */
  compile(): void;
}

/**
 * Subscription of an element to the frame signals of its layer
 * @internal
 */
export class UILayerFrameListener {
  private readonly layer: UILayer;
  private readonly handlers: UILayerFrameHandlers;

  constructor(layer: UILayer, handlers: UILayerFrameHandlers) {
    this.layer = layer;
    this.handlers = handlers;
    layer.signalUpdating.on(this.handleUpdating);
    layer.signalSynchronizing.on(this.handleSynchronizing);
    layer.signalCompiling.on(this.handleCompiling);
  }

  public destroy(): void {
    this.layer.signalUpdating.off(this.handleUpdating);
    this.layer.signalSynchronizing.off(this.handleSynchronizing);
    this.layer.signalCompiling.off(this.handleCompiling);
  }

  private readonly handleUpdating = (deltaTime: number): void => {
    this.handlers.update(deltaTime);
  };

  private readonly handleSynchronizing = (): void => {
    this.handlers.synchronize();
  };

  private readonly handleCompiling = (): void => {
    this.handlers.compile();
  };
}

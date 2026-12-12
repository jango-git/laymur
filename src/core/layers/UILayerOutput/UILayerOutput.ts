import type { Camera, Material, WebGLRenderer } from "three";

import type { UIColorOutput } from "../../miscellaneous/UIColorOutput.js";
import type { UISceneWrapper } from "../../wrappers/UISceneWrapper/UISceneWrapper.js";

/**
 * Where the content of a layer ends up: the current render target, a texture of its own or a
 * scene of the user. The layer updates its content, the output places it and draws it. The
 * output is the one writer of the transform of the content group.
 * @internal
 */
export abstract class UILayerOutput {
  private contentInternal: UISceneWrapper | null = null;

  /** @param colorOutput Color the planes write, fixed for the life of the layer */
  constructor(public readonly colorOutput: UIColorOutput) {}

  /** Whether the output draws into a render target of its own */
  public get ownsRenderTarget(): boolean {
    return false;
  }

  /** Whether the output draws with a camera of its own, see {@link setViewCamera} */
  public get hasOwnCamera(): boolean {
    return false;
  }

  /** Camera shown instead of the camera of the layer, null for none */
  public get viewCamera(): Camera | null {
    return null;
  }

  /** Content of the layer the output belongs to */
  protected get content(): UISceneWrapper {
    if (this.contentInternal === null) {
      throw new Error("UILayerOutput.content: the output is not attached to a layer");
    }
    return this.contentInternal;
  }

  /**
   * Called once by the layer, with its content built for the color of the output
   */
  public attach(content: UISceneWrapper, width: number, height: number): void {
    if (this.contentInternal !== null) {
      throw new Error("UILayerOutput.attach: the output belongs to another layer");
    }
    this.contentInternal = content;
    this.mount();
    this.resize(width, height);
  }

  /**
   * Shows the content with another camera, as a debug view does, or with the camera of the layer
   * again for null
   * @throws If the output has no camera of its own, see {@link hasOwnCamera}
   */
  public setViewCamera(camera: Camera | null): void {
    if (camera !== null) {
      throw new Error("UILayerOutput.setViewCamera: the layer is drawn by the scene of the user");
    }
  }

  /**
   * Shows or hides the content as the mode of the layer asks. An output that draws by itself
   * draws nothing for a hidden layer, since the layer skips its draw.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Overridden by outputs drawn by the scene of the user
  public setLayerVisible(visible: boolean): void {}

  /** Follows a new size of the layer */
  public abstract resize(width: number, height: number): void;

  /**
   * Builds the programs of the content as the output draws it
   * @returns The materials whose programs were built, see `whenProgramsReady`
   */
  public abstract compile(renderer: WebGLRenderer): Material[];

  /** Draws the content, after it was updated for the frame */
  public abstract draw(renderer: WebGLRenderer): void;

  /** Takes the content out of where the output put it and frees the GPU resources of the output */
  public abstract destroy(): void;

  /** Puts the content group where the output draws it */
  protected abstract mount(): void;
}

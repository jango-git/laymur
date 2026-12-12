import type { Camera, Material, WebGLRenderer } from "three";
import { Color, OrthographicCamera, Scene } from "three";

import { compileObject } from "../../miscellaneous/programCompile.js";
import type { UIColorOutput } from "../../miscellaneous/UIColorOutput.js";
import { UILayerOutput } from "./UILayerOutput.js";

/** Near and far planes of the camera of the layer, around the depths the elements take */
const CAMERA_DEPTH_RANGE = 1024;

let originalClearColor = new Color();
let originalClearAlpha = 0;
let originalAutoClear = false;
let originalAutoClearColor = false;
let originalAutoClearDepth = false;
let originalAutoClearStencil = false;

/**
 * Output drawing the content in a scene of its own, with the camera of the layer, in layer units
 * with the origin at the bottom left corner
 * @internal
 */
export abstract class UICameraOutput extends UILayerOutput {
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(
    0,
    1,
    1,
    0,
    -CAMERA_DEPTH_RANGE,
    CAMERA_DEPTH_RANGE,
  );
  private viewCameraInternal: Camera | null = null;

  /** @param colorOutput Color the planes write, fixed for the life of the layer */
  constructor(colorOutput: UIColorOutput) {
    super(colorOutput);
    this.camera.matrixAutoUpdate = false;
    this.camera.matrixWorldAutoUpdate = false;
  }

  public override get hasOwnCamera(): boolean {
    return true;
  }

  public override get viewCamera(): Camera | null {
    return this.viewCameraInternal;
  }

  /** Camera the content is drawn with */
  private get activeCamera(): Camera {
    return this.viewCameraInternal ?? this.camera;
  }

  public override setViewCamera(camera: Camera | null): void {
    if (camera !== this.viewCameraInternal) {
      this.viewCameraInternal = camera;
      this.content.invalidate();
    }
  }

  public override resize(width: number, height: number): void {
    this.camera.right = width;
    this.camera.top = height;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Builds the programs of the planes and of the objects of the content, hidden ones included,
   * as drawn into the current render target
   */
  public override compile(renderer: WebGLRenderer): Material[] {
    this.content.flush();
    return compileObject(renderer, this.scene, this.activeCamera);
  }

  public override destroy(): void {
    this.scene.remove(this.content.content);
  }

  protected override mount(): void {
    this.scene.add(this.content.content);
  }

  /**
   * Draws the content into the current render target
   * @param clearColor Whether the color is cleared to transparent black first, as for a texture
   *   of its own. Otherwise only depth and stencil are cleared and the content is drawn over the
   *   target.
   */
  protected renderScene(renderer: WebGLRenderer, clearColor: boolean): void {
    this.content.flush();

    originalClearColor = renderer.getClearColor(originalClearColor);
    originalClearAlpha = renderer.getClearAlpha();
    originalAutoClear = renderer.autoClear;
    originalAutoClearColor = renderer.autoClearColor;
    originalAutoClearDepth = renderer.autoClearDepth;
    originalAutoClearStencil = renderer.autoClearStencil;

    renderer.autoClear = false;
    renderer.autoClearColor = false;
    renderer.autoClearDepth = false;
    renderer.autoClearStencil = false;
    renderer.setClearColor(0x000000, clearColor ? 0 : 1);

    renderer.clear(clearColor, true, true);
    renderer.render(this.scene, this.activeCamera);

    renderer.setClearColor(originalClearColor);
    renderer.setClearAlpha(originalClearAlpha);
    renderer.autoClear = originalAutoClear;
    renderer.autoClearColor = originalAutoClearColor;
    renderer.autoClearDepth = originalAutoClearDepth;
    renderer.autoClearStencil = originalAutoClearStencil;
  }
}

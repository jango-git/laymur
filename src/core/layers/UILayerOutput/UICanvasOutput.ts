import type { WebGLRenderer } from "three";

import { UICameraOutput } from "./UICameraOutput.js";

/**
 * Draws the content of the layer over whatever the current render target holds, the canvas or a
 * target of the user
 * @internal
 */
export class UICanvasOutput extends UICameraOutput {
  public override draw(renderer: WebGLRenderer): void {
    this.renderScene(renderer, false);
  }
}

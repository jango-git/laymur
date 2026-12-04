import type { UILayer } from "../core/index.js";
import { UIColorOutput } from "../core/index.js";
import { patchSRGBOutput } from "../core/miscellaneous/material-patch/patchSRGBOutput.js";
import { bindLineResolution } from "./miscellaneous.js";
import { UIDebugLabels } from "./UIDebugLabels.js";
import { UIDebugLines } from "./UIDebugLines.js";

/** Drawn after the elements of the layer */
const DEBUG_RENDER_ORDER = 8192;

/**
 * What a debug view draws over a layer: line segments and text labels, two draw calls in all.
 * Rewritten every frame between {@link begin} and {@link end}, and drawn again only when that
 * changed anything.
 * @internal
 */
export class UIDebugOverlay {
  public readonly lines = new UIDebugLines(DEBUG_RENDER_ORDER);
  public readonly labels = new UIDebugLabels(DEBUG_RENDER_ORDER + 1);

  constructor(private readonly layer: UILayer) {
    bindLineResolution(this.lines.object, layer.drawsIntoOwnTexture);
    const srgbOutput = layer.sceneWrapper.colorOutput === UIColorOutput.SRGB;
    patchSRGBOutput(this.lines.material, srgbOutput);
    patchSRGBOutput(this.labels.material, srgbOutput);
    layer.sceneWrapper.insertCustomObject(this.lines.object);
    layer.sceneWrapper.insertCustomObject(this.labels.object);
  }

  public begin(): void {
    this.lines.begin();
    this.labels.begin();
  }

  /** Uploads what changed since the last frame and has the layer draw again if anything did */
  public end(): void {
    const linesChanged = this.lines.end();
    const labelsChanged = this.labels.end();
    if (linesChanged || labelsChanged) {
      this.layer.invalidate();
    }
  }

  public destroy(): void {
    if (!this.layer.destroyed) {
      this.layer.sceneWrapper.removeCustomObject(this.lines.object);
      this.layer.sceneWrapper.removeCustomObject(this.labels.object);
    }
    this.lines.destroy();
    this.labels.destroy();
  }
}

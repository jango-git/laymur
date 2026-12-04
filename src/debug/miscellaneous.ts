import type { Material, Object3D, SpriteMaterial, WebGLRenderer } from "three";
import { Mesh, Sprite, Vector4 } from "three";
import type { LineMaterial } from "three/addons/lines/LineMaterial.js";
import type { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";

import type { UILayer } from "../core/index.js";
import { patchSRGBOutput, UIColorOutput, UITextureLayer } from "../core/index.js";

export const DEBUG_RENDER_ORDER = 8192;
export const DEBUG_LINE_WIDTH = 2;
export const DEBUG_BADGE_SIZE = 150;
export const DEBUG_BADGE_FONT_SIZE = 30;
export const DEBUG_BADGE_FONT_FAMILY = "monospace";
export const DEBUG_BADGE_BACKGROUND_COLOR = "rgba(0, 0, 0, 0.8)";

const debugViewport = new Vector4();

function isLineMaterial(material: Material): material is LineMaterial {
  return (material as Partial<LineMaterial>).isLineMaterial === true;
}

/**
 * Sets the resolution of a line material before each draw: the size of the texture of a texture
 * layer, the viewport of the canvas otherwise. Three.js 0.165 and later write the canvas viewport
 * before each draw and earlier versions keep the value set here, so the handler replaces theirs
 * to keep line widths the same on every version.
 */
function bindLineResolution(line: Mesh, material: LineMaterial, ownTexture: boolean): void {
  line.onBeforeRender = (renderer: WebGLRenderer): void => {
    const target = renderer.getRenderTarget();
    if (ownTexture && target !== null) {
      material.resolution.set(target.width, target.height);
    } else {
      renderer.getViewport(debugViewport);
      material.resolution.set(debugViewport.z, debugViewport.w);
    }
  };
}

/**
 * Prepares the objects of a debug overlay before it is added to the layer: line widths follow the
 * target, and the materials write the color the layer writes.
 */
export function prepareDebugObject(layer: UILayer, container: Object3D): void {
  const ownTexture = layer instanceof UITextureLayer;
  const srgbOutput = layer.sceneWrapper.colorOutput === UIColorOutput.SRGB;
  container.traverse((object) => {
    if (!(object instanceof Mesh) && !(object instanceof Sprite)) {
      return;
    }
    const material = object.material as Material;
    if (object instanceof Mesh && isLineMaterial(material)) {
      bindLineResolution(object, material, ownTexture);
    }
    if (srgbOutput) {
      patchSRGBOutput(material);
    }
  });
}

function arePositionsEqual(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Writes the state of a debug overlay into its objects only where it changed, and tells the layer
 * when anything did, so that a texture layer draws again
 */
export class UIDebugChanges {
  private changed = true;
  private readonly linePositions = new Map<LineSegmentsGeometry, number[]>();

  /** Marks a change made outside the methods below, such as a new tint or text */
  public markChanged(): void {
    this.changed = true;
  }

  public setLinePositions(geometry: LineSegmentsGeometry, positions: number[]): void {
    const previous = this.linePositions.get(geometry);
    if (previous !== undefined && arePositionsEqual(previous, positions)) {
      return;
    }
    this.linePositions.set(geometry, positions);
    geometry.setPositions(positions);
    this.changed = true;
  }

  public setPosition(object: Object3D, x: number, y: number): void {
    if (object.position.x !== x || object.position.y !== y || object.position.z !== 0) {
      object.position.set(x, y, 0);
      this.changed = true;
    }
  }

  public setVisible(object: Object3D, visible: boolean): void {
    if (object.visible !== visible) {
      object.visible = visible;
      this.changed = true;
    }
  }

  public setRotation(material: SpriteMaterial, rotation: number): void {
    if (material.rotation !== rotation) {
      material.rotation = rotation;
      this.changed = true;
    }
  }

  /** Invalidates the layer if anything changed since the last call */
  public commit(layer: UILayer): void {
    if (this.changed) {
      this.changed = false;
      layer.invalidate();
    }
  }
}

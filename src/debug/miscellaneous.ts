import type { Material, WebGLRenderer } from "three";
import { Vector4 } from "three";
import type { LineMaterial } from "three/addons/lines/LineMaterial.js";
import type { LineSegments2 } from "three/addons/lines/LineSegments2.js";

const debugViewport = new Vector4();

/**
 * Sets the resolution of a line material before each draw to the size of the layer texture when
 * the layer draws into one, and to the canvas viewport otherwise. The handler replaces the one of
 * three.js 0.165 and later, which always writes the canvas viewport, so line widths match on every
 * three.js version.
 */
export function bindLineResolution(lines: LineSegments2, ownTexture: boolean): void {
  const material = lines.material as LineMaterial & Material;
  lines.onBeforeRender = (renderer: WebGLRenderer): void => {
    const target = renderer.getRenderTarget();
    if (ownTexture && target !== null) {
      material.resolution.set(target.width, target.height);
    } else {
      renderer.getViewport(debugViewport);
      material.resolution.set(debugViewport.z, debugViewport.w);
    }
  };
}

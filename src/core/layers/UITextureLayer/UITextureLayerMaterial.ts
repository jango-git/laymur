import type { IUniform } from "three";
import { LinearSRGBColorSpace, ShaderMaterial } from "three";

import type { CompileShader } from "../../miscellaneous/material-patch/materialPatch.js";
import { isUIModeVisible } from "../../miscellaneous/UIMode.js";
import srgbTransferSource from "../../shaders/UISRGBTransfer.js";
import type { UITextureLayer } from "./UITextureLayer.js";

const vertexShader = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>

varying vec2 laymurUv;

void main() {
    laymurUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <logdepthbuf_vertex>
    #include <clipping_planes_vertex>
}
`;

/**
 * The texture holds sRGB-encoded premultiplied color. Drawn onto an sRGB canvas, it is decoded to
 * linear and encoded again by the output conversion of the renderer, which cancel out, so the
 * layer looks as on a viewport layer. Drawn into a linear target, as for postprocessing, the
 * color is decoded apart from alpha and premultiplied again. Fully empty texels are discarded.
 */
const fragmentShader = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>

uniform sampler2D map;
uniform float opacity;
varying vec2 laymurUv;

${srgbTransferSource}

void main() {
    #include <clipping_planes_fragment>
    #include <logdepthbuf_fragment>
    vec4 texel = texture2D(map, laymurUv);
    if (max(max(texel.r, texel.g), max(texel.b, texel.a)) <= 0.0) {
        discard;
    }
    #ifdef LAYMUR_LINEAR_OUTPUT
        vec3 color = texel.a > 0.0 ? laymurSRGBToLinear(texel.rgb / texel.a) * texel.a : vec3(0.0);
        gl_FragColor = vec4(color, texel.a) * opacity;
    #else
        gl_FragColor = linearToOutputTexel(vec4(laymurSRGBToLinear(texel.rgb), texel.a)) * opacity;
    #endif
}
`;

/** Marks a program drawn into a linear target, from the parameters three.js builds it for */
function defineOutput(shader: CompileShader): void {
  if ((shader as { outputColorSpace?: string }).outputColorSpace === LinearSRGBColorSpace) {
    shader.fragmentShader = "#define LAYMUR_LINEAR_OUTPUT\n" + shader.fragmentShader;
  }
}

/**
 * Material showing a `UITextureLayer` on any mesh with uv coordinates, as the screen of a model.
 * Transparent, with premultiplied alpha, depth tested and not written. Not tone mapped. Hidden
 * while the layer is hidden, and once it is destroyed.
 *
 * `opacity` fades the texture as a whole, so overlapping elements do not show through each
 * other, unlike `UILayer.opacity`.
 */
export class UITextureLayerMaterial extends ShaderMaterial {
  public readonly layer: UITextureLayer;

  /** @throws If the layer is destroyed */
  constructor(layer: UITextureLayer) {
    if (layer.destroyed) {
      throw new Error("UITextureLayerMaterial.constructor.layer: destroyed");
    }
    super({
      uniforms: { map: { value: layer.texture } },
      vertexShader,
      fragmentShader,
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      toneMapped: false,
      clipping: true,
    });
    this.layer = layer;
    this.uniforms["opacity"] = this.createOpacityUniform();
    this.onBeforeCompile = defineOutput;
    this.followLayerVisibility();
  }

  /** Uniform reading `opacity` when three.js uploads it */
  private createOpacityUniform(): IUniform<number> {
    return Object.defineProperty({} as IUniform<number>, "value", {
      get: (): number => this.opacity,
      set: (): void => {
        return;
      },
    });
  }

  /**
   * Makes `visible` hide the material while the layer is hidden, and once it is destroyed, as
   * well as when set to false
   */
  private followLayerVisibility(): void {
    let visible = this.visible;
    Object.defineProperty(this, "visible", {
      get: (): boolean => visible && !this.layer.destroyed && isUIModeVisible(this.layer.mode),
      set: (value: boolean): void => {
        visible = value;
      },
    });
  }
}

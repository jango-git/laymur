import { ShaderMaterial } from "three";

import { isUIModeVisible } from "../../miscellaneous/UIMode.js";
import srgbTransferSource from "../../shaders/UISRGBTransfer.js";
import type { UILayerMode } from "../UILayer/UILayer.Internal.js";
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
 * The texture holds sRGB-encoded premultiplied color. It is decoded to linear and passed through
 * the output conversion of the renderer: drawn onto an sRGB canvas, the two cancel out and the
 * layer looks as on a viewport layer, drawn into a linear target, as for postprocessing, it
 * stays linear. Fully empty texels are discarded, so the layer can write depth.
 */
const fragmentShader = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>

uniform sampler2D map;
varying vec2 laymurUv;

${srgbTransferSource}

void main() {
    #include <clipping_planes_fragment>
    #include <logdepthbuf_fragment>
    vec4 texel = texture2D(map, laymurUv);
    if (max(max(texel.r, texel.g), max(texel.b, texel.a)) <= 0.0) {
        discard;
    }
    gl_FragColor = linearToOutputTexel(vec4(laymurSRGBToLinear(texel.rgb), texel.a));
}
`;

/**
 * Material showing a `UITextureLayer` on any mesh with uv coordinates, as the screen of a model.
 * Transparent, with premultiplied alpha, depth tested and not written. Not tone mapped. Hidden
 * while the layer is hidden, and once it is destroyed.
 */
export class UITextureLayerMaterial extends ShaderMaterial {
  /** Layer shown by the material */
  public readonly layer: UITextureLayer;

  constructor(layer: UITextureLayer) {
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
    this.visible = isUIModeVisible(layer.mode);
    layer.signalModeChanged.on(this.handleModeChanged);
    layer.signalDestroyed.on(this.handleLayerDestroyed);
  }

  /** Stops following the layer and frees the program */
  public override dispose(): void {
    this.unsubscribe();
    super.dispose();
  }

  private unsubscribe(): void {
    this.layer.signalModeChanged.off(this.handleModeChanged);
    this.layer.signalDestroyed.off(this.handleLayerDestroyed);
  }

  private readonly handleModeChanged = (mode: UILayerMode): void => {
    this.visible = isUIModeVisible(mode);
  };

  /** The texture is freed with the layer */
  private readonly handleLayerDestroyed = (): void => {
    this.unsubscribe();
    this.visible = false;
  };
}

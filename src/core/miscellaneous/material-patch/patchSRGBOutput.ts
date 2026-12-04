import type { IUniform, Material } from "three";

import srgbTransferSource from "../../shaders/UISRGBTransfer.js";
import type { CompileShader } from "./materialPatch.js";
import { installCompilePatch, renameMain } from "./materialPatch.js";

const ORIGINAL_MAIN = "laymurOutputOriginalMain";

const CACHE_KEY_SUFFIX = "|laymur-srgb-output";

const SUBJECT = "patchSRGBOutput.material";

const FRAGMENT_HEADER = /* glsl */ `
uniform float laymurOutputSRGB;
`;

const FRAGMENT_FOOTER = /* glsl */ `
void main() {
    laymurOutputOriginalMain();
    if (laymurOutputSRGB > 0.5) {
        #ifdef OPAQUE
            gl_FragColor = vec4(laymurLinearToSRGB(gl_FragColor.rgb), 1.0);
        #elif defined(PREMULTIPLIED_ALPHA)
            if (gl_FragColor.a > 0.0) {
                gl_FragColor.rgb = laymurLinearToSRGB(gl_FragColor.rgb / gl_FragColor.a) * gl_FragColor.a;
            }
        #else
            gl_FragColor.rgb = laymurLinearToSRGB(gl_FragColor.rgb);
        #endif
    }
}
`;

/** Switch of a patched material, 1 to encode */
class OutputSwitch implements IUniform<number> {
  public value = 1;

  /** Patch of the shaders of the material, created once */
  public readonly patch = (shader: CompileShader): void => {
    shader.uniforms["laymurOutputSRGB"] = this;
    shader.fragmentShader =
      FRAGMENT_HEADER +
      srgbTransferSource +
      renameMain(shader.fragmentShader, ORIGINAL_MAIN, `${SUBJECT}.fragmentShader`) +
      FRAGMENT_FOOTER;
  };
}

/** Switch of each patched material, kept for the life of the material */
const MATERIAL_SWITCHES = new WeakMap<Material, OutputSwitch>();

/**
 * Makes a three.js material that laymur does not build itself write what a layer with
 * `UIColorOutput.SRGB` writes: sRGB-encoded color, and alpha 1 for opaque materials. Without it
 * the material comes out darker on such a layer, since three.js writes linear color into render
 * targets. The shader is patched once and keeps the patch for the life of the material, so
 * turning the encoding off again recompiles nothing.
 * @param enabled Whether the material encodes its output. False draws it as three.js does.
 * @throws If the material is not supported, see `assertPatchable`
 * @internal
 */
export function patchSRGBOutput(material: Material, enabled: boolean): void {
  let outputSwitch = MATERIAL_SWITCHES.get(material);
  if (outputSwitch === undefined) {
    if (!enabled) {
      return;
    }
    outputSwitch = new OutputSwitch();
    MATERIAL_SWITCHES.set(material, outputSwitch);
  }
  installCompilePatch(material, SUBJECT, CACHE_KEY_SUFFIX, outputSwitch.patch);
  outputSwitch.value = enabled ? 1 : 0;
}

import type { Material } from "three";

import srgbTransferSource from "../../shaders/UISRGBTransfer.js";
import type { CompilePatchState } from "./materialPatch.js";
import { installCompilePatch, renameMain } from "./materialPatch.js";

const ORIGINAL_MAIN = "laymurOutputOriginalMain";

const CACHE_KEY_SUFFIX = "|laymur-srgb-output";

const FRAGMENT_FOOTER = /* glsl */ `
void main() {
    laymurOutputOriginalMain();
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
`;

const MATERIAL_STATES = new WeakMap<Material, CompilePatchState>();

/**
 * Makes a three.js material that laymur does not build itself, such as that of a Spine skeleton
 * or of a custom object, write what a layer with `UIColorOutput.SRGB` writes: sRGB-encoded
 * color, and alpha 1 for opaque materials. Without it the material comes out darker on such a
 * layer, since three.js writes linear color into render targets.
 *
 * Patch only materials drawn on such layers, see `layer.sceneWrapper.colorOutput`: on the canvas
 * the color would be encoded twice. Does nothing for a material already patched, unless its
 * onBeforeCompile was replaced since, in which case the new one is wrapped as well.
 * Not supported: RawShaderMaterial and GLSL3 shaders.
 * @param material Material to patch
 * @throws If the material is not supported
 */
export function patchSRGBOutput(material: Material): void {
  const subject = "patchSRGBOutput.material";
  const state = installCompilePatch(
    material,
    MATERIAL_STATES.get(material),
    subject,
    CACHE_KEY_SUFFIX,
    (shader) => {
      shader.fragmentShader =
        srgbTransferSource +
        renameMain(shader.fragmentShader, ORIGINAL_MAIN, `${subject}.fragmentShader`) +
        FRAGMENT_FOOTER;
    },
  );
  MATERIAL_STATES.set(material, state);
}

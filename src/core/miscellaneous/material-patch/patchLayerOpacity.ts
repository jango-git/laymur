import type { IUniform, Material } from "three";

import type { CompileShader } from "./materialPatch.js";
import { installCompilePatch, renameMain } from "./materialPatch.js";

const ORIGINAL_MAIN = "laymurOpacityOriginalMain";

const CACHE_KEY_SUFFIX = "|laymur-opacity";

const SUBJECT = "bindLayerOpacity.material";

const FRAGMENT_HEADER = /* glsl */ `
uniform float laymurObjectOpacity;
`;

const FRAGMENT_FOOTER = /* glsl */ `
void main() {
    laymurOpacityOriginalMain();
    #ifndef OPAQUE
        #ifdef PREMULTIPLIED_ALPHA
            gl_FragColor *= laymurObjectOpacity;
        #else
            gl_FragColor.a *= laymurObjectOpacity;
        #endif
    #endif
}
`;

/** Opacity a patched material follows, that of a layer or 1 once unbound */
interface OpacityBinding {
  source: IUniform<number> | null;
  /** Uniform of the material, reading the source when three.js uploads it */
  readonly uniform: IUniform<number>;
  /** Patch of the shaders of the material, created once */
  readonly patch: (shader: CompileShader) => void;
}

function createBinding(): OpacityBinding {
  const binding: { source: IUniform<number> | null } = { source: null };
  const uniform = Object.defineProperty({} as IUniform<number>, "value", {
    get: (): number => binding.source?.value ?? 1,
    set: (): void => {
      return;
    },
  });
  const patch = (shader: CompileShader): void => {
    shader.uniforms["laymurObjectOpacity"] = uniform;
    shader.fragmentShader =
      FRAGMENT_HEADER +
      renameMain(shader.fragmentShader, ORIGINAL_MAIN, `${SUBJECT}.fragmentShader`) +
      FRAGMENT_FOOTER;
  };
  return Object.assign(binding, { uniform, patch });
}

/** Binding of each patched material, kept for the life of the material */
const MATERIAL_BINDINGS = new WeakMap<Material, OpacityBinding>();

/**
 * Makes a three.js material that laymur does not build itself follow the opacity of a layer.
 * Its whole output is scaled for premultiplied alpha, only alpha otherwise. Opaque materials are
 * left as they are. The shader is patched once and keeps the patch for the life of the
 * material, so binding it again or unbinding it recompiles nothing.
 * @param opacity Opacity uniform of the layer, shared by its planes. Null draws the material
 *   unfaded again.
 * @throws If the material is not supported, see `assertPatchable`
 * @internal
 */
export function bindLayerOpacity(material: Material, opacity: IUniform<number> | null): void {
  let binding = MATERIAL_BINDINGS.get(material);
  if (binding === undefined) {
    if (opacity === null) {
      return;
    }
    binding = createBinding();
    MATERIAL_BINDINGS.set(material, binding);
  }
  installCompilePatch(material, SUBJECT, CACHE_KEY_SUFFIX, binding.patch);
  binding.source = opacity;
}

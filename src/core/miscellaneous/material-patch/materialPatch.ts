import { GLSL3, Material, RawShaderMaterial, ShaderMaterial } from "three";

/**
 * onBeforeCompile of the installed three.js. Its shader argument is `Shader` in the typings before
 * 0.160 and `WebGLProgramParametersWithUniforms` from 0.160 on.
 */
export type CompileCallback = Material["onBeforeCompile"];

/** Shader argument of onBeforeCompile */
export type CompileShader = Parameters<CompileCallback>[0];

/** Matches `void main()` and `void main(void)` */
const MAIN_PATTERN = /\bvoid\s+main\s*\(\s*(?:void)?\s*\)/g;

function countMains(code: string): number {
  return code.match(MAIN_PATTERN)?.length ?? 0;
}

/**
 * Renames the main() function of a shader, so that a new main() can call it.
 * @param code Shader source
 * @param name New name of the original main()
 * @param subject Value name for error messages
 * @throws If the shader has no main() or more than one
 */
export function renameMain(code: string, name: string, subject: string): string {
  if (countMains(code) !== 1) {
    throw new Error(`${subject}: expected exactly one main() function in the shader`);
  }
  return code.replace(MAIN_PATTERN, `void ${name}()`);
}

/**
 * Checks that the shaders of a material can be wrapped.
 * @throws For RawShaderMaterial, GLSL3 shaders and shaders without exactly one main()
 */
function assertPatchable(material: Material, subject: string): void {
  if (material instanceof RawShaderMaterial) {
    throw new Error(`${subject}: RawShaderMaterial has no three.js prefix to rely on`);
  }
  if (material instanceof ShaderMaterial) {
    if (material.glslVersion === GLSL3) {
      throw new Error(`${subject}: GLSL3 shaders are not supported, use the default version`);
    }
    if (countMains(material.vertexShader) !== 1 || countMains(material.fragmentShader) !== 1) {
      throw new Error(`${subject}: expected exactly one main() function in each shader`);
    }
  }
}

/** Patch of the onBeforeCompile of a material, kept for the life of the material */
export interface CompilePatchState {
  /** The callback installed as onBeforeCompile, to notice when it is replaced */
  patchedCompile: CompileCallback;
  /** customProgramCacheKey of the material before it was first patched */
  baseCacheKey: () => string;
}

/**
 * Wraps the current onBeforeCompile of the material: the previous callback runs first, then the
 * patch edits the shader. The material keeps the program cache key it had before, with the
 * suffix appended: the default key is the source of onBeforeCompile, which would be the same
 * wrapper for materials patched over different callbacks. Does nothing if the patch is installed
 * and onBeforeCompile was not replaced since; a replaced callback is wrapped as well.
 * @param state State of the patch on the material, undefined if not patched yet
 * @param subject Value name for error messages
 * @returns State of the installed patch, the same object if nothing was installed
 * @throws If the material is not supported, see {@link assertPatchable}
 */
export function installCompilePatch(
  material: Material,
  state: CompilePatchState | undefined,
  subject: string,
  cacheKeySuffix: string,
  patch: (shader: CompileShader) => void,
): CompilePatchState {
  if (state?.patchedCompile === material.onBeforeCompile) {
    return state;
  }
  assertPatchable(material, subject);

  const baseCacheKey = state?.baseCacheKey ?? material.customProgramCacheKey;
  const previousCompile: CompileCallback = material.onBeforeCompile;
  const patchedCompile: CompileCallback = (shader, renderer) => {
    previousCompile.call(material, shader, renderer);
    patch(shader);
  };

  material.onBeforeCompile = patchedCompile;
  material.customProgramCacheKey = (): string =>
    (baseCacheKey === Material.prototype.customProgramCacheKey
      ? previousCompile.toString()
      : baseCacheKey.call(material)) + cacheKeySuffix;

  material.needsUpdate = true;
  return { patchedCompile, baseCacheKey };
}

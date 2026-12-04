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
 * @param name New name of the original main()
 * @throws If the shader has no main() or more than one
 */
export function renameMain(code: string, name: string, subject: string): string {
  if (countMains(code) !== 1) {
    throw new Error(`${subject}: expected exactly one main() function in the shader`);
  }
  return code.replace(MAIN_PATTERN, `void ${name}()`);
}

/**
 * Checks that laymur can wrap the shaders of a material.
 * @throws For RawShaderMaterial, GLSL3 shaders and shaders without exactly one main()
 */
export function assertPatchable(material: Material, subject: string): void {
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

/** Patches laymur installed on a material, kept for the life of the material */
interface MaterialPatches {
  /** The callback installed as onBeforeCompile, to notice when it is replaced */
  installedCompile: CompileCallback | null;
  /** The callback installed as customProgramCacheKey, to notice when it is replaced */
  installedCacheKey: (() => string) | null;
  /** onBeforeCompile the patches run after, that of the material or the one replacing it */
  baseCompile: CompileCallback;
  /** Patches by cache key suffix, in the order they were first installed */
  patches: Map<string, (shader: CompileShader) => void>;
  /** Whether the patches are running, so that a callback wrapping an installed one runs them once */
  compiling: boolean;
}

const MATERIAL_PATCHES = new WeakMap<Material, MaterialPatches>();

/**
 * Builds the onBeforeCompile laymur installs over the given one. It runs the given callback,
 * then every patch once. Called again while the patches run, as from a callback of the user that
 * wraps it, it runs only the given callback.
 */
function createInstalledCompile(
  material: Material,
  entry: MaterialPatches,
  baseCompile: CompileCallback,
): CompileCallback {
  return (shader, renderer) => {
    if (entry.compiling) {
      baseCompile.call(material, shader, renderer);
      return;
    }
    entry.compiling = true;
    try {
      baseCompile.call(material, shader, renderer);
      for (const patch of entry.patches.values()) {
        patch(shader);
      }
    } finally {
      entry.compiling = false;
    }
  };
}

/**
 * Builds the customProgramCacheKey laymur installs, the given key with the suffix of every patch
 * appended. The default key of three.js is the source of onBeforeCompile, which would be the
 * same for materials patched over different callbacks, so the source of the callback the patches
 * run after stands in for it.
 */
function createInstalledCacheKey(
  material: Material,
  entry: MaterialPatches,
  baseCacheKey: () => string,
): () => string {
  return () => {
    const baseKey =
      baseCacheKey === Material.prototype.customProgramCacheKey
        ? entry.baseCompile.toString()
        : baseCacheKey.call(material);
    return baseKey + Array.from(entry.patches.keys()).join("");
  };
}

/**
 * Installs a patch of the shaders of the material. The onBeforeCompile of the material runs
 * first, then every patch installed on it, each once, in the order they were first installed,
 * also when a callback of the user wraps the installed one. Does nothing if the patch is
 * installed and neither onBeforeCompile nor customProgramCacheKey was replaced since. A replaced
 * callback runs before the patches from then on.
 * @param cacheKeySuffix Identifies the patch, unique per kind of patch
 * @returns Whether anything was installed
 * @throws If the material is not supported, see {@link assertPatchable}
 */
export function installCompilePatch(
  material: Material,
  subject: string,
  cacheKeySuffix: string,
  patch: (shader: CompileShader) => void,
): boolean {
  let entry = MATERIAL_PATCHES.get(material);
  if (
    entry?.installedCompile === material.onBeforeCompile &&
    entry.installedCacheKey === material.customProgramCacheKey &&
    entry.patches.has(cacheKeySuffix)
  ) {
    return false;
  }
  assertPatchable(material, subject);

  if (entry === undefined) {
    entry = {
      installedCompile: null,
      installedCacheKey: null,
      baseCompile: material.onBeforeCompile,
      patches: new Map(),
      compiling: false,
    };
    MATERIAL_PATCHES.set(material, entry);
  }
  entry.patches.set(cacheKeySuffix, patch);

  if (material.onBeforeCompile !== entry.installedCompile) {
    entry.baseCompile = material.onBeforeCompile;
    entry.installedCompile = createInstalledCompile(material, entry, entry.baseCompile);
    material.onBeforeCompile = entry.installedCompile;
  }
  if (material.customProgramCacheKey !== entry.installedCacheKey) {
    entry.installedCacheKey = createInstalledCacheKey(
      material,
      entry,
      material.customProgramCacheKey,
    );
    material.customProgramCacheKey = entry.installedCacheKey;
  }
  material.needsUpdate = true;
  return true;
}

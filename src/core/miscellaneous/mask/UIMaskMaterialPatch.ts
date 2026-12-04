import type { IUniform, Material } from "three";
import { ShaderMaterial, Vector3, Vector4 } from "three";

import maskSource from "../../shaders/UIShapeMask.js";
import type { CompilePatchState, CompileShader } from "../material-patch/materialPatch.js";
import { installCompilePatch, renameMain } from "../material-patch/materialPatch.js";
import type { UIMask } from "./UIMask.js";
import {
  SHAPE_MASK_DATA_MODE_OFFSET,
  SHAPE_MASK_DATA_ROW0_OFFSET,
  SHAPE_MASK_DATA_ROW1_OFFSET,
  SHAPE_MASK_DATA_SHAPE_OFFSET,
  SHAPE_MASK_MODE_DISABLED,
  SHAPE_MASK_PROGRAM,
} from "./UIShapeMask.Internal.js";

interface MaskUniforms {
  laymurMaskRow0: IUniform<Vector3>;
  laymurMaskRow1: IUniform<Vector3>;
  laymurMaskShape: IUniform<Vector4>;
  laymurMaskMode: IUniform<number>;
}

/**
 * Patch state of a material, kept for the life of the material. The uniforms belong to the
 * material: three.js binds them once per compiled program, and reuses cached programs without
 * calling onBeforeCompile again.
 */
interface MaterialState {
  /** Patch updating the uniforms; null once removed, with the mask turned off */
  owner: UIMaskMaterialPatch | null;
  uniforms: MaskUniforms;
  compile: CompilePatchState;
}

const ORIGINAL_MAIN = "laymurMaskOriginalMain";

const VERTEX_HEADER = /* glsl */ `
uniform vec3 laymurMaskRow0;
uniform vec3 laymurMaskRow1;
varying vec2 laymurMaskLocal;
`;

const VERTEX_FOOTER = /* glsl */ `
void main() {
    laymurMaskOriginalMain();
    vec3 laymurMaskPoint = vec3((modelMatrix * vec4(position, 1.0)).xy, 1.0);
    laymurMaskLocal = vec2(
        dot(laymurMaskRow0, laymurMaskPoint),
        dot(laymurMaskRow1, laymurMaskPoint)
    );
}
`;

const FRAGMENT_HEADER = /* glsl */ `
uniform vec4 laymurMaskShape;
uniform float laymurMaskMode;
varying vec2 laymurMaskLocal;
${maskSource}
`;

const FRAGMENT_FOOTER = /* glsl */ `
void main() {
    laymurMaskOriginalMain();
    if (laymurMaskMode > -0.5) {
        float laymurCoverage = laymurMaskCoverage(laymurMaskLocal, laymurMaskShape, laymurMaskMode);
        #ifdef OPAQUE
            // Without blending the edge cannot fade, so it is cut in the middle
            if (laymurCoverage < 0.5) discard;
        #else
            if (laymurCoverage <= 0.0) discard;
            #ifdef PREMULTIPLIED_ALPHA
                gl_FragColor *= laymurCoverage;
            #else
                gl_FragColor.a *= laymurCoverage;
            #endif
        #endif
    }
}
`;

const CACHE_KEY_SUFFIX = "|laymur-mask";

const MATERIAL_STATES = new WeakMap<Material, MaterialState>();

function createUniforms(): MaskUniforms {
  return {
    laymurMaskRow0: { value: new Vector3() },
    laymurMaskRow1: { value: new Vector3() },
    laymurMaskShape: { value: new Vector4() },
    laymurMaskMode: { value: SHAPE_MASK_MODE_DISABLED },
  };
}

function patchShader(shader: CompileShader, uniforms: MaskUniforms): void {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader =
    VERTEX_HEADER +
    renameMain(shader.vertexShader, ORIGINAL_MAIN, "UIMaskMaterialPatch.vertexShader") +
    VERTEX_FOOTER;
  shader.fragmentShader =
    FRAGMENT_HEADER +
    renameMain(shader.fragmentShader, ORIGINAL_MAIN, "UIMaskMaterialPatch.fragmentShader") +
    FRAGMENT_FOOTER;
}

/**
 * Turns on the derivatives the mask edge needs on WebGL1 (three.js before r163), which a
 * ShaderMaterial asks for itself. Built-in materials get none and take a world unit as the
 * pixel size. The typings of r163 and later no longer declare the flag.
 */
function enableDerivatives(material: Material): void {
  if (material instanceof ShaderMaterial) {
    (material.extensions as { derivatives?: boolean }).derivatives = true;
    material.defines = { ...material.defines };
    material.defines["LAYMUR_MASK_DERIVATIVES"] = "";
  }
}

/**
 * Applies a UIShapeMask to three.js materials that laymur does not build itself, such as those of a
 * Spine skeleton or a custom object placed among the planes.
 *
 * The patch wraps the main() functions of the shaders: the vertex shader computes the
 * mask-local position from the model matrix and the position attribute, the fragment shader
 * scales the output by the mask coverage (all of it for premultiplied alpha, alpha only
 * otherwise; opaque materials are cut at the middle of the edge). One {@link update} per
 * frame serves every material of the patch.
 *
 * A patched shader stays patched for the life of the material: {@link remove} only turns its
 * mask off, so nothing is recompiled. Not supported: RawShaderMaterial, GLSL3 shaders, and
 * GPU-side vertex transforms such as InstancedMesh, skinning or morphing, since the mask is
 * evaluated at the position attribute; Spine skeletons are deformed on the CPU and work.
 *
 * ```ts
 * const patch = new UIMaskMaterialPatch();
 * patch.apply(material);       // once per material, safe to repeat
 * patch.update(element.mask);  // every frame, before rendering
 * patch.destroy();             // turns the mask off on every material
 * ```
 */
export class UIMaskMaterialPatch {
  private readonly materials = new Set<Material>();
  private appliedMask: UIMask | null = null;
  private appliedVersion = -1;

  /**
   * Patches the material. Does nothing if this patch already patched it, unless its
   * onBeforeCompile was replaced since, in which case the new one is wrapped as well.
   * @param material Material whose shaders get the mask
   * @throws If another patch owns the material, or the material is not supported
   */
  public apply(material: Material): void {
    const subject = "UIMaskMaterialPatch.apply.material";
    const state = MATERIAL_STATES.get(material);
    if (state !== undefined && state.owner !== null && state.owner !== this) {
      throw new Error(`${subject}: owned by another UIMaskMaterialPatch`);
    }

    const uniforms = state?.uniforms ?? createUniforms();
    const compile = installCompilePatch(
      material,
      state?.compile,
      subject,
      CACHE_KEY_SUFFIX,
      (shader) => {
        patchShader(shader, uniforms);
      },
    );
    if (compile !== state?.compile) {
      enableDerivatives(material);
    }

    if (state === undefined) {
      MATERIAL_STATES.set(material, { owner: this, uniforms, compile });
    } else {
      state.compile = compile;
      state.owner = this;
    }

    if (!this.materials.has(material)) {
      this.materials.add(material);
      // The material gets the current mask on the next update
      this.appliedVersion = -1;
    }
  }

  /**
   * Turns the mask off on the material and stops updating it. The shader stays patched, so
   * another patch can take the material over without a recompile.
   * Does nothing if this patch does not own the material.
   */
  public remove(material: Material): void {
    const state = MATERIAL_STATES.get(material);
    if (state?.owner !== this) {
      return;
    }

    state.owner = null;
    state.uniforms.laymurMaskMode.value = SHAPE_MASK_MODE_DISABLED;
    this.materials.delete(material);
  }

  /**
   * Writes the mask into the uniforms of every patched material; null turns masking off.
   * Call it every frame before rendering: the mask follows its source.
   * @throws If the mask is not a UIShapeMask
   */
  public update(mask: UIMask | null): void {
    if (mask !== this.appliedMask) {
      this.appliedMask = mask;
      this.appliedVersion = -1;
    }

    if (mask === null || mask.destroyed) {
      for (const material of this.materials) {
        this.resolveUniforms(material).laymurMaskMode.value = SHAPE_MASK_MODE_DISABLED;
      }
      return;
    }

    if (mask.program.name !== SHAPE_MASK_PROGRAM.name) {
      throw new Error(`UIMaskMaterialPatch.update.mask: only UIShapeMask is supported`);
    }

    mask.resolve();
    if (mask.version === this.appliedVersion) {
      return;
    }
    this.appliedVersion = mask.version;

    const data = mask.data;
    for (const material of this.materials) {
      const uniforms = this.resolveUniforms(material);
      uniforms.laymurMaskRow0.value.fromArray(data, SHAPE_MASK_DATA_ROW0_OFFSET);
      uniforms.laymurMaskRow1.value.fromArray(data, SHAPE_MASK_DATA_ROW1_OFFSET);
      uniforms.laymurMaskShape.value.fromArray(data, SHAPE_MASK_DATA_SHAPE_OFFSET);
      uniforms.laymurMaskMode.value = data[SHAPE_MASK_DATA_MODE_OFFSET];
    }
  }

  /** Turns the mask off on every material of the patch */
  public destroy(): void {
    for (const material of [...this.materials]) {
      this.remove(material);
    }
    this.appliedMask = null;
  }

  private resolveUniforms(material: Material): MaskUniforms {
    const state = MATERIAL_STATES.get(material);
    if (state === undefined) {
      throw new Error(`UIMaskMaterialPatch.resolveUniforms.material: material is not patched`);
    }
    return state.uniforms;
  }
}

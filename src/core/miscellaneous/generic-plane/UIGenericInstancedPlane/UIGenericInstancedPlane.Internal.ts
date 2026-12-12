import {
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix3,
  Matrix4,
  NoBlending,
  NormalBlending,
  ShaderMaterial,
  Uint16BufferAttribute,
  Vector2,
  Vector3,
  Vector4,
} from "three";

import { UIColor } from "../../color/UIColor.js";
import type { UIMaskProgram } from "../../mask/UIMask.Internal.js";
import { UITransparencyMode } from "../../UITransparencyMode.js";
import type { GLProperty, PlaneLayerOutput, PlaneMaskVariant, UIProperty } from "../shared.js";
import {
  buildGenericPlaneFragmentShader,
  LAYER_OPACITY_UNIFORM,
  resolveGLSLTypeInfo,
} from "../shared.js";
import type { VaryingFieldSpec } from "../varyingPacking.js";
import { isIdentifierReferenced, packVaryings } from "../varyingPacking.js";
import type { PackedFieldSpec, PackedLayout } from "./UIGenericInstancedPlane.Layout.js";
import {
  buildPackedAttributeDeclarations,
  buildPackedFieldComponents,
  buildPackedFieldSpec,
  buildPackedLayout,
  resolvePackedField,
} from "./UIGenericInstancedPlane.Layout.js";

export const INSTANCED_PLANE_GEOMETRY = ((): InstancedBufferGeometry => {
  const geometry = new InstancedBufferGeometry();

  const indices = new Uint16Array([0, 2, 1, 2, 3, 1]);
  geometry.setIndex(new Uint16BufferAttribute(indices, 1));

  const positions = new Float32Array([0, 1, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0]);
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));

  const uvs = new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]);
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));

  return geometry;
})();

export const CAPACITY_STEP = 4;
export const INITIAL_CAPACITY = 1;

const TEMP_COLOR_VECTOR = new Vector4();

/** @param affine Write a Matrix3 as a 2D affine transform, its three columns without the bottom row */
export function writePropertyToArray(
  value: UIProperty,
  array: Float32Array,
  offset: number,
  affine = false,
): void {
  if (affine && value instanceof Matrix3) {
    const elements = value.elements;
    array[offset] = elements[0];
    array[offset + 1] = elements[1];
    array[offset + 2] = elements[3];
    array[offset + 3] = elements[4];
    array[offset + 4] = elements[6];
    array[offset + 5] = elements[7];
  } else if (value instanceof UIColor) {
    value.toGLSLColor(TEMP_COLOR_VECTOR);
    array[offset] = TEMP_COLOR_VECTOR.x;
    array[offset + 1] = TEMP_COLOR_VECTOR.y;
    array[offset + 2] = TEMP_COLOR_VECTOR.z;
    array[offset + 3] = TEMP_COLOR_VECTOR.w;
  } else if (value instanceof Vector2) {
    array[offset] = value.x;
    array[offset + 1] = value.y;
  } else if (value instanceof Vector3) {
    array[offset] = value.x;
    array[offset + 1] = value.y;
    array[offset + 2] = value.z;
  } else if (value instanceof Vector4) {
    array[offset] = value.x;
    array[offset + 1] = value.y;
    array[offset + 2] = value.z;
    array[offset + 3] = value.w;
  } else if (value instanceof Matrix3 || value instanceof Matrix4) {
    const elements = value.elements;
    for (let j = 0; j < elements.length; j++) {
      array[offset + j] = elements[j];
    }
  } else if (typeof value === "number") {
    array[offset] = value;
  }
}

export const BUILTIN_TRANSFORM = "instanceTransform";
export const BUILTIN_VISIBILITY = "instanceVisibility";
export const BUILTIN_BLEND = "instanceBlend";
export const BUILTIN_HSL = "instanceHSL";

/**
 * Builtin fields only the vertex shader reads. Every other field, builtin blend and HSL included,
 * is passed on to the fragment shader as a p_* varying, unless the mask program marks it as
 * vertex only.
 */
const BUILTIN_VERTEX_ONLY: readonly string[] = [BUILTIN_TRANSFORM, BUILTIN_VISIBILITY];

/** Name of the uniform a textured mask program samples */
export const MASK_TEXTURE_UNIFORM = "laymurMaskTexture";

/**
 * The transform is a Matrix4, but the plane is a unit quad at z = 0 and every element transform
 * is affine. The z basis column only ever multiplies 0 and the bottom row is always (0, 0, 0, 1).
 * Only the x basis, y basis and translation columns are stored, without their w components, and
 * the shader applies them as mat3(xBasis, yBasis, translation) * vec3(position.xy, 1.0).
 * Translation z is the depth, see TRANSFORM_DEPTH_OFFSET.
 */
const BUILTIN_TRANSFORM_SPEC: PackedFieldSpec = {
  name: BUILTIN_TRANSFORM,
  glslTypeName: "mat3",
  flatSize: 16,
  columns: [
    { sourceOffset: 0, size: 3 },
    { sourceOffset: 4, size: 3 },
    { sourceOffset: 12, size: 3 },
  ],
};

export function buildPlaneLayout(
  varyingProperties: Record<string, GLProperty>,
  maskProgram: UIMaskProgram | null,
): PackedLayout {
  const specs: PackedFieldSpec[] = [
    BUILTIN_TRANSFORM_SPEC,
    buildPackedFieldSpec(BUILTIN_VISIBILITY, resolveGLSLTypeInfo("number")),
    buildPackedFieldSpec(BUILTIN_BLEND, resolveGLSLTypeInfo("number")),
    buildPackedFieldSpec(BUILTIN_HSL, resolveGLSLTypeInfo("Vector3")),
  ];

  if (maskProgram !== null) {
    for (const { name, type } of maskProgram.fields) {
      specs.push(buildPackedFieldSpec(name, resolveGLSLTypeInfo(type)));
    }
  }

  for (const name in varyingProperties) {
    specs.push(buildPackedFieldSpec(name, varyingProperties[name].glslTypeInfo));
  }

  return buildPackedLayout(specs);
}

export function buildPackedAttribute(itemSize: number, capacity: number): InstancedBufferAttribute {
  return new InstancedBufferAttribute(new Float32Array(capacity * itemSize), itemSize);
}

/**
 * Builds the material of a plane mesh. Masks and alpha hashing need derivatives, which WebGL1
 * (three.js before r163) has only when the material asks for them. The typings of r163 and later
 * no longer declare the flag.
 */
export function buildMaterial(
  source: string,
  uniformProperties: Record<string, GLProperty>,
  layout: PackedLayout,
  transparency: UITransparencyMode,
  mask: PlaneMaskVariant | null,
  layerOutput: PlaneLayerOutput,
): { material: ShaderMaterial; varyingRowCount: number } {
  const uniforms: Record<string, { value: unknown }> = {
    [LAYER_OPACITY_UNIFORM]: layerOutput.opacity,
  };
  const uniformDeclarations: string[] = [];

  for (const name in uniformProperties) {
    const { value, glslTypeInfo } = uniformProperties[name];
    uniforms[`p_${name}`] = {
      value: value instanceof UIColor ? value.toGLSLColor() : value,
    };
    uniformDeclarations.push(`uniform ${glslTypeInfo.glslTypeName} p_${name};`);
  }

  const maskProgram = mask?.program;
  if (maskProgram?.textured === true) {
    uniforms[MASK_TEXTURE_UNIFORM] = { value: mask?.samplerTexture ?? null };
  }

  /* Every value the fragment shader may read, as p_* fields */
  const candidates: VaryingFieldSpec[] = [
    { name: "p_uv", glslTypeName: "vec2", components: ["uv.x", "uv.y"] },
  ];
  const vertexOnly = [
    ...BUILTIN_VERTEX_ONLY,
    ...(maskProgram?.fields.filter((field) => field.vertexOnly).map(({ name }) => name) ?? []),
  ];
  for (const [name, field] of layout.fields) {
    if (!vertexOnly.includes(name)) {
      candidates.push({
        name: `p_${name}`,
        glslTypeName: field.glslTypeName,
        components: buildPackedFieldComponents(layout, field),
        affine: field.affine,
      });
    }
  }

  const visibility = resolvePackedField(layout, BUILTIN_VISIBILITY).expression;
  const transform = resolvePackedField(layout, BUILTIN_TRANSFORM).expression;

  let maskVertex = "";
  if (maskProgram !== undefined) {
    candidates.push(...maskProgram.varyings);
    /* layerPosition.z carries the depth, the mask map only takes the plane position */
    maskVertex = /* glsl */ `
      vec3 maskPoint = vec3(layerPosition.xy, 1.0);
      ${maskProgram.buildVertex((name) => resolvePackedField(layout, name).expression)}
    `;
  }

  const alphaTestValue = 0.0075;
  const premultipliedAlpha = transparency === UITransparencyMode.BLEND;

  /*
   * Only fields the fragment shader reads take varyings. The blend factor, for one, is read by
   * premultiplied shaders only. The shader without fields tells which ones it reads.
   */
  const unpackedFragment = buildGenericPlaneFragmentShader(
    uniformDeclarations,
    [],
    [],
    source,
    alphaTestValue,
    premultipliedAlpha,
    layerOutput.colorOutput,
    maskProgram,
  );
  const fields = candidates.filter(({ name }) => isIdentifierReferenced(unpackedFragment, name));
  const packed = packVaryings(fields);

  const fieldDeclarations = [...packed.declarations];
  const fieldAssignments: string[] = [];
  for (const { name, glslTypeName } of fields) {
    fieldDeclarations.push(`${glslTypeName} ${name};`);
    fieldAssignments.push(`${name} = ${packed.fragmentExpressions.get(name) ?? ""};`);
  }

  const vertexShader = /* glsl */ `
    #include <common>
    #include <logdepthbuf_pars_vertex>

    ${buildPackedAttributeDeclarations(layout).join("\n")}

    ${uniformDeclarations.join("\n")}

    ${packed.declarations.join("\n")}

    void main() {
      if (${visibility} < 0.5) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }

      vec3 layerPosition = ${transform} * vec3(position.xy, 1.0);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(layerPosition, 1.0);
      #include <logdepthbuf_vertex>
      ${maskVertex}

      ${packed.vertexAssignments.join("\n")}
    }
  `;

  const fragmentShader = buildGenericPlaneFragmentShader(
    uniformDeclarations,
    fieldDeclarations,
    fieldAssignments,
    source,
    alphaTestValue,
    premultipliedAlpha,
    layerOutput.colorOutput,
    maskProgram,
  );

  const material = new ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    /*
     * Every plane is drawn with the transparent objects, so that renderOrder alone orders HASH
     * planes among BLEND ones. HASH planes write their color as it is.
     */
    transparent: true,
    blending: transparency === UITransparencyMode.BLEND ? NormalBlending : NoBlending,
    alphaTest: alphaTestValue,
    alphaHash: transparency === UITransparencyMode.HASH,
    depthWrite: false,
    depthTest: true,
    side: DoubleSide,
    forceSinglePass: true,
    premultipliedAlpha,
  });

  if (maskProgram !== undefined || transparency === UITransparencyMode.HASH) {
    (material.extensions as { derivatives?: boolean }).derivatives = true;
  }

  return { material, varyingRowCount: packed.rowCount };
}

/** Moves `count` items by `delta` items within the array. Overlapping ranges are handled. */
export function shiftBufferRegion(
  array: Float32Array,
  itemSize: number,
  fromIndex: number,
  count: number,
  delta: number,
): void {
  if (count <= 0 || delta === 0) {
    return;
  }

  const srcOffset = fromIndex * itemSize;
  const dstOffset = (fromIndex + delta) * itemSize;
  const length = count * itemSize;

  array.copyWithin(dstOffset, srcOffset, srcOffset + length);
}

export function copyBetweenBuffers(
  src: Float32Array,
  srcOffset: number,
  dst: Float32Array,
  dstOffset: number,
  length: number,
): void {
  for (let i = 0; i < length; i++) {
    dst[dstOffset + i] = src[srcOffset + i];
  }
}

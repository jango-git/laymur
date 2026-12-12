import type { IUniform, ShaderMaterial } from "three";
import { Matrix3, Matrix4, Texture, Vector2, Vector3, Vector4 } from "three";

import { UIColor } from "../color/UIColor.js";
import { buildColorOutput, buildColorOutputDeclarations } from "../colorOutput.js";
import type { UIMaskProgram } from "../mask/UIMask.Internal.js";
import { UIAffineMatrix3 } from "../UIAffineMatrix3.js";
import type { UIColorOutput } from "../UIColorOutput.js";
import { checkSRGBSupport } from "../webglCapabilities.js";

/** What the planes of one layer share */
export interface PlaneLayerOutput {
  readonly colorOutput: UIColorOutput;
  /** Opacity of the layer, one uniform read by every plane of the layer */
  readonly opacity: IUniform<number>;
}

/** Name of the uniform holding the opacity of the layer */
export const LAYER_OPACITY_UNIFORM = "laymurLayerOpacity";

export type UIProperty =
  Texture | UIColor | Vector2 | Vector3 | Vector4 | Matrix3 | Matrix4 | number;

export type UIPropertyName =
  | "Texture"
  | "UIColor"
  | "Vector2"
  | "Vector3"
  | "Vector4"
  | "Matrix3"
  | "UIAffineMatrix3"
  | "Matrix4"
  | "number";

export type UIPropertyConstructor =
  | typeof Texture
  | typeof UIColor
  | typeof Vector2
  | typeof Vector3
  | typeof Vector4
  | typeof Matrix3
  | typeof UIAffineMatrix3
  | typeof Matrix4
  | NumberConstructor;

export type UIPropertyCopyTo = UIColor | Vector2 | Vector3 | Vector4 | Matrix3 | Matrix4;

export type UIPropertyCopyFrom = UIColor & Vector2 & Vector3 & Vector4 & Matrix3 & Matrix4;

export interface GLTypeInfo {
  glslTypeName: string;
  bufferSize: number;
  /**
   * Number of columns, each holding bufferSize / columnCount floats: one per column of a matrix,
   * one for a scalar or vector, none for a non-instantiable type. As a vertex attribute the type
   * takes one location per column.
   */
  columnCount: number;
  instantiable: boolean;
  /**
   * Whether a mat3 is stored as a 2D affine transform, as three columns of two floats with the
   * bottom row taken as (0, 0, 1). See UIAffineMatrix3.
   */
  affine?: boolean;
}

export interface GLProperty {
  value: UIProperty;
  glslTypeInfo: GLTypeInfo;
}

export interface HSLAdjustment {
  /** Hue shift in turns (degrees / 360), wrapped in the shader */
  h: number;
  /** Saturation multiplier */
  s: number;
  /** Lightness offset */
  l: number;
}

const GLSL_TYPE_INFO_FLOAT: GLTypeInfo = Object.freeze({
  glslTypeName: "float",
  bufferSize: 1,
  columnCount: 1,
  instantiable: true,
} as const);

const GLSL_TYPE_INFO_SAMPLER2D: GLTypeInfo = Object.freeze({
  glslTypeName: "sampler2D",
  bufferSize: -1,
  columnCount: 0,
  instantiable: false,
} as const);

const GLSL_TYPE_INFO_VEC2: GLTypeInfo = Object.freeze({
  glslTypeName: "vec2",
  bufferSize: 2,
  columnCount: 1,
  instantiable: true,
} as const);

const GLSL_TYPE_INFO_VEC3: GLTypeInfo = Object.freeze({
  glslTypeName: "vec3",
  bufferSize: 3,
  columnCount: 1,
  instantiable: true,
} as const);

const GLSL_TYPE_INFO_VEC4: GLTypeInfo = Object.freeze({
  glslTypeName: "vec4",
  bufferSize: 4,
  columnCount: 1,
  instantiable: true,
} as const);

const GLSL_TYPE_INFO_MAT3: GLTypeInfo = Object.freeze({
  glslTypeName: "mat3",
  bufferSize: 9,
  columnCount: 3,
  instantiable: true,
} as const);

const GLSL_TYPE_INFO_AFFINE_MAT3: GLTypeInfo = Object.freeze({
  glslTypeName: "mat3",
  bufferSize: 6,
  columnCount: 3,
  instantiable: true,
  affine: true,
} as const);

const GLSL_TYPE_INFO_MAT4: GLTypeInfo = Object.freeze({
  glslTypeName: "mat4",
  bufferSize: 16,
  columnCount: 4,
  instantiable: true,
} as const);

export function resolveGLSLTypeInfo(
  value: UIProperty | UIPropertyName | UIPropertyConstructor,
): GLTypeInfo {
  if (typeof value === "string") {
    switch (value) {
      case "number":
        return GLSL_TYPE_INFO_FLOAT;
      case "Texture":
        return GLSL_TYPE_INFO_SAMPLER2D;
      case "UIColor":
        return GLSL_TYPE_INFO_VEC4;
      case "Vector2":
        return GLSL_TYPE_INFO_VEC2;
      case "Vector3":
        return GLSL_TYPE_INFO_VEC3;
      case "Vector4":
        return GLSL_TYPE_INFO_VEC4;
      case "Matrix3":
        return GLSL_TYPE_INFO_MAT3;
      case "UIAffineMatrix3":
        return GLSL_TYPE_INFO_AFFINE_MAT3;
      case "Matrix4":
        return GLSL_TYPE_INFO_MAT4;
      default:
        throw new Error(`resolveGLSLTypeInfo.value: unsupported property type name "${value}"`);
    }
  }
  if (typeof value === "function") {
    if (value === Number) {
      return GLSL_TYPE_INFO_FLOAT;
    }
    if (value === Texture) {
      return GLSL_TYPE_INFO_SAMPLER2D;
    }
    if (value === UIColor) {
      return GLSL_TYPE_INFO_VEC4;
    }
    if (value === Vector2) {
      return GLSL_TYPE_INFO_VEC2;
    }
    if (value === Vector3) {
      return GLSL_TYPE_INFO_VEC3;
    }
    if (value === Vector4) {
      return GLSL_TYPE_INFO_VEC4;
    }
    if (value === UIAffineMatrix3) {
      return GLSL_TYPE_INFO_AFFINE_MAT3;
    }
    if (value === Matrix3) {
      return GLSL_TYPE_INFO_MAT3;
    }
    if (value === Matrix4) {
      return GLSL_TYPE_INFO_MAT4;
    }
    throw new Error(
      `resolveGLSLTypeInfo.value: unsupported property type constructor ${value.name}`,
    );
  }
  if (typeof value === "number") {
    return GLSL_TYPE_INFO_FLOAT;
  }
  if (value instanceof Texture) {
    return GLSL_TYPE_INFO_SAMPLER2D;
  }
  if (value instanceof UIColor) {
    return GLSL_TYPE_INFO_VEC4;
  }
  if (value instanceof Vector2) {
    return GLSL_TYPE_INFO_VEC2;
  }
  if (value instanceof Vector3) {
    return GLSL_TYPE_INFO_VEC3;
  }
  if (value instanceof Vector4) {
    return GLSL_TYPE_INFO_VEC4;
  }
  if (value instanceof UIAffineMatrix3) {
    return GLSL_TYPE_INFO_AFFINE_MAT3;
  }
  if (value instanceof Matrix3) {
    return GLSL_TYPE_INFO_MAT3;
  }
  if (value instanceof Matrix4) {
    return GLSL_TYPE_INFO_MAT4;
  }
  throw new Error(`resolveGLSLTypeInfo.value: unsupported property type`);
}

export function resolvePropertyUniform(
  name: string,
  material: ShaderMaterial,
): IUniform<UIProperty> {
  const uniform = material.uniforms[`p_${name}`] as IUniform<UIProperty> | undefined;
  if (uniform === undefined) {
    throw new Error(`resolvePropertyUniform.name: unknown uniform "p_${name}"`);
  }
  return uniform;
}

export function arePropertiesPartiallyCompatible(
  full: Readonly<Record<string, Readonly<GLProperty>>>,
  partial: Readonly<Record<string, Readonly<GLProperty>>>,
): boolean {
  for (const key in partial) {
    if (!(key in full)) {
      return false;
    }

    if (!isSameGLSLLayout(full[key].glslTypeInfo, partial[key].glslTypeInfo)) {
      return false;
    }

    if (!full[key].glslTypeInfo.instantiable && full[key].value !== partial[key].value) {
      return false;
    }
  }

  return true;
}

/**
 * Whether two sets of properties build the same shader: the same names with the same GLSL types
 * and layouts. Values are not compared.
 */
export function arePropertiesSameShape(
  a: Readonly<Record<string, Readonly<GLProperty>>>,
  b: Readonly<Record<string, Readonly<GLProperty>>>,
): boolean {
  const names = Object.keys(a);
  if (names.length !== Object.keys(b).length) {
    return false;
  }
  for (const name of names) {
    if (!(name in b) || !isSameGLSLLayout(a[name].glslTypeInfo, b[name].glslTypeInfo)) {
      return false;
    }
  }
  return true;
}

/** Whether two properties take the same GLSL type with the same layout */
function isSameGLSLLayout(a: Readonly<GLTypeInfo>, b: Readonly<GLTypeInfo>): boolean {
  /* An affine mat3 and a full one share the GLSL type but not the layout */
  return a.glslTypeName === b.glslTypeName && a.bufferSize === b.bufferSize;
}

export function convertUIPropertiesToGLProperties(
  uiProperties: Record<string, UIProperty>,
): Record<string, GLProperty> {
  const glProperties: Record<string, GLProperty> = {};

  for (const name in uiProperties) {
    const value = uiProperties[name];
    glProperties[name] = { value, glslTypeInfo: resolveGLSLTypeInfo(value) };
  }

  return glProperties;
}

export function cloneProperty<T extends UIProperty>(property: T): T {
  if (typeof property === "number" || property instanceof Texture) {
    return property;
  }

  return property.clone() as T;
}

export function cloneProperties(
  properties: Record<string, UIProperty>,
): Record<string, UIProperty> {
  const result: Record<string, UIProperty> = {};
  for (const name in properties) {
    result[name] = cloneProperty(properties[name]);
  }
  return result;
}

export function cloneGLProperties(
  properties: Record<string, GLProperty>,
): Record<string, GLProperty> {
  const result: Record<string, GLProperty> = {};
  for (const name in properties) {
    const prop = properties[name];
    result[name] = {
      value: cloneProperty(prop.value),
      glslTypeInfo: prop.glslTypeInfo,
    };
  }
  return result;
}

/** Shader variant of a masked plane, made of the mask program and the texture it samples */
export interface PlaneMaskVariant {
  program: UIMaskProgram;
  samplerTexture: Texture | null;
}

/** Mask applied to a plane, its variant together with the packed data */
export interface PlaneMask extends PlaneMaskVariant {
  data: Readonly<Float32Array>;
}

/** Whether two planes are the same mask variant, both unmasked or with one program and texture */
export function isSameMaskVariant(
  a: Readonly<PlaneMaskVariant> | null,
  b: Readonly<PlaneMaskVariant> | null,
): boolean {
  if (a === null || b === null) {
    return a === b;
  }
  return a.program === b.program && a.samplerTexture === b.samplerTexture;
}

/** Index of the depth in Matrix4.elements, carried as the z of the translation */
export const TRANSFORM_DEPTH_OFFSET = 14;

export function extractDepth(transform: Matrix4): number {
  return transform.elements[TRANSFORM_DEPTH_OFFSET];
}

/**
 * Builds the fragment shader of a plane. The p_* fields the source reads are plain globals,
 * filled from the packed varyings at the start of main (see varyingPacking.ts).
 * @param fieldDeclarations Packed varying and p_* global declarations
 * @param fieldAssignments Statements filling the p_* globals from the packed varyings
 * @param maskProgram Program of the mask, for masked planes only
 */
export function buildGenericPlaneFragmentShader(
  uniformDeclarations: string[],
  fieldDeclarations: string[],
  fieldAssignments: string[],
  source: string,
  alphaTestValue: number,
  usePremultipliedAlpha: boolean,
  colorOutput: UIColorOutput,
  maskProgram?: UIMaskProgram,
): string {
  return /* glsl */ `
    #define PI 3.14159265359
    #define SRGB_SUPPORTED ${checkSRGBSupport() ? "1" : "0"}
    ${maskProgram === undefined ? "" : "#define LAYMUR_MASK_DERIVATIVES"}

    uniform float ${LAYER_OPACITY_UNIFORM};
    ${uniformDeclarations.join("\n")}

    ${fieldDeclarations.join("\n")}

    /* The unit quad position equals its uv */
    #define p_position vec3(p_uv, 0.0)

    #include <alphahash_pars_fragment>

    ${buildColorOutputDeclarations(colorOutput)}

    vec4 srgbTexture2D(sampler2D textureSampler, vec2 uv) {
      #if SRGB_SUPPORTED
        return texture2D(textureSampler, uv);
      #else
        vec4 textureValue = texture2D(textureSampler, uv);
        return vec4(pow(textureValue.rgb, vec3(2.2)), textureValue.a);
      #endif
    }

    /* p_instanceHSL is (hue shift in turns, saturation multiplier, lightness offset) */
    vec3 rgbToHsl(vec3 color) {
      float maxChannel = max(color.r, max(color.g, color.b));
      float minChannel = min(color.r, min(color.g, color.b));
      float chroma = maxChannel - minChannel;
      float lightness = (maxChannel + minChannel) * 0.5;
      float hue = 0.0;
      float saturation = 0.0;
      if (chroma > 0.0) {
        saturation = lightness > 0.5
          ? chroma / (2.0 - maxChannel - minChannel)
          : chroma / (maxChannel + minChannel);
        if (maxChannel == color.r) {
          hue = (color.g - color.b) / chroma + (color.g < color.b ? 6.0 : 0.0);
        } else if (maxChannel == color.g) {
          hue = (color.b - color.r) / chroma + 2.0;
        } else {
          hue = (color.r - color.g) / chroma + 4.0;
        }
        hue /= 6.0;
      }
      return vec3(hue, saturation, lightness);
    }

    float hueToRgbChannel(float low, float high, float hue) {
      hue = fract(hue);
      if (hue < 1.0 / 6.0) return low + (high - low) * 6.0 * hue;
      if (hue < 1.0 / 2.0) return high;
      if (hue < 2.0 / 3.0) return low + (high - low) * (2.0 / 3.0 - hue) * 6.0;
      return low;
    }

    vec3 hslToRgb(vec3 hsl) {
      float hue = hsl.x;
      float saturation = hsl.y;
      float lightness = hsl.z;
      if (saturation <= 0.0) {
        return vec3(lightness);
      }
      float high = lightness < 0.5
        ? lightness * (1.0 + saturation)
        : lightness + saturation - lightness * saturation;
      float low = 2.0 * lightness - high;
      return vec3(
        hueToRgbChannel(low, high, hue + 1.0 / 3.0),
        hueToRgbChannel(low, high, hue),
        hueToRgbChannel(low, high, hue - 1.0 / 3.0)
      );
    }

    vec3 applyInstanceHSL(vec3 color) {
      vec3 hsl = rgbToHsl(color);
      hsl.x = fract(hsl.x + p_instanceHSL.x);
      hsl.y = clamp(hsl.y * p_instanceHSL.y, 0.0, 1.0);
      hsl.z = clamp(hsl.z + p_instanceHSL.z, 0.0, 1.0);
      return hslToRgb(hsl);
    }

    ${maskProgram?.fragmentSource ?? ""}

    #include <logdepthbuf_pars_fragment>

    /* The source defines vec4 draw() */
    ${source}
    void main() {
      #include <logdepthbuf_fragment>
      ${fieldAssignments.join("\n")}

      vec4 diffuseColor = draw();

      if (p_instanceHSL != vec3(0.0, 1.0, 0.0)) {
        diffuseColor.rgb = applyInstanceHSL(diffuseColor.rgb);
      }

      ${maskProgram === undefined ? "" : `diffuseColor.a *= ${maskProgram.coverage};`}
      diffuseColor.a *= ${LAYER_OPACITY_UNIFORM};

      if (diffuseColor.a <= ${alphaTestValue.toFixed(8)}) {
        discard;
      }
      #ifdef USE_ALPHAHASH
        if (diffuseColor.a < getAlphaHashThreshold(p_position)) {
          discard;
        }
      #endif

      ${buildColorOutput(colorOutput, usePremultipliedAlpha ? "p_instanceBlend" : null)}
    }
  `;
}

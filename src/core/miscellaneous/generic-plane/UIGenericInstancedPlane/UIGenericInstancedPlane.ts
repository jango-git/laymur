import type { InstancedBufferGeometry, Matrix4, ShaderMaterial, WebGLRenderer } from "three";
import { Mesh, Texture } from "three";

import { assertVaryingBudget, assertVertexAttributeBudget } from "../../asserts.js";
import type { UITransparencyMode } from "../../UITransparencyMode.js";
import type { GLProperty, HSLAdjustment, PlaneLayerOutput, PlaneMaskVariant } from "../shared.js";
import {
  arePropertiesPartiallyCompatible,
  arePropertiesSameShape,
  cloneGLProperties,
  isSameMaskVariant,
  resolvePropertyUniform,
  TRANSFORM_DEPTH_OFFSET,
} from "../shared.js";
import { UIPackedInstanceBuffer } from "./UIGenericInstancedPlane.Buffer.js";
import {
  buildMaterial,
  buildPlaneLayout,
  BUILTIN_BLEND,
  BUILTIN_HSL,
  BUILTIN_TRANSFORM,
  BUILTIN_VISIBILITY,
  INSTANCED_PLANE_GEOMETRY,
  MASK_TEXTURE_UNIFORM,
  writePropertyToArray,
} from "./UIGenericInstancedPlane.Internal.js";
import type {
  PackedComponent,
  PackedField,
  PackedLayout,
} from "./UIGenericInstancedPlane.Layout.js";
import { resolvePackedComponent, resolvePackedField } from "./UIGenericInstancedPlane.Layout.js";

const TEMP_FIELD_VALUES = new Float32Array(16);

/**
 * Instanced shader plane mesh for batched rendering.
 *
 * Operates on indices, not handlers. The registry maps handlers to indices. Elements are
 * ordered by ascending depth within the buffer.
 *
 * Per-instance data (the builtin transform, visibility, blend and HSL plus every instantiable
 * property) is packed into as few vertex attributes as possible, see
 * UIGenericInstancedPlane.Layout.ts, and stored in UIGenericInstancedPlane.Buffer.ts. The depth
 * is read back from the packed transform.
 *
 * The mesh is visible while at least one of its instances is, so three.js skips a mesh of hidden
 * instances only. The vertex shader collapses the hidden instances of a visible mesh.
 *
 * A masked plane is a separate shader variant with the fields of its mask program added, and
 * a textured program samples one texture per plane. Unmasked planes pay nothing for masking.
 * See UIMask.Internal.ts for the mask programs.
 *
 * @internal
 */
export class UIGenericInstancedPlane extends Mesh {
  public readonly source: string;
  public readonly transparency: UITransparencyMode;
  public readonly mask: PlaneMaskVariant | null;
  private readonly layerOutput: PlaneLayerOutput;
  private readonly instancedGeometry: InstancedBufferGeometry;
  private readonly shaderMaterial: ShaderMaterial;
  private properties: Record<string, GLProperty>;
  private uniformProperties: Record<string, GLProperty>;
  private readonly layout: PackedLayout;
  private readonly buffer: UIPackedInstanceBuffer;

  private readonly transformField: PackedField;
  private readonly visibilityField: PackedField;
  private readonly blendField: PackedField;
  private readonly hslField: PackedField;
  /** Fields of the mask program with their offsets in the packed mask data */
  private readonly maskFields: readonly { field: PackedField; offset: number }[];

  private readonly depthComponent: PackedComponent;
  private readonly visibilityComponent: PackedComponent;

  private readonly vertexAttributeCount: number;
  private readonly vertexAttributeSubject: string;
  private readonly varyingRowCount: number;

  private visibleInstancesCount = 0;

  constructor(
    source: string,
    properties: Record<string, GLProperty>,
    transparency: UITransparencyMode,
    mask: PlaneMaskVariant | null,
    layerOutput: PlaneLayerOutput,
    initialCapacity = 1,
  ) {
    const uniformProperties: Record<string, GLProperty> = {};
    const varyingProperties: Record<string, GLProperty> = {};

    for (const name in properties) {
      const descriptor = properties[name];
      if (descriptor.glslTypeInfo.instantiable) {
        varyingProperties[name] = descriptor;
      } else {
        uniformProperties[name] = descriptor;
      }
    }

    const layout = buildPlaneLayout(varyingProperties, mask?.program ?? null);
    const instancedGeometry = INSTANCED_PLANE_GEOMETRY.clone();
    const { material: shaderMaterial, varyingRowCount } = buildMaterial(
      source,
      uniformProperties,
      layout,
      transparency,
      mask,
      layerOutput,
    );

    super(instancedGeometry, shaderMaterial);

    this.frustumCulled = false;
    this.matrixAutoUpdate = false;
    this.visible = false;

    this.source = source;
    this.transparency = transparency;
    this.layerOutput = layerOutput;
    this.mask =
      mask === null ? null : { program: mask.program, samplerTexture: mask.samplerTexture };
    this.instancedGeometry = instancedGeometry;
    this.shaderMaterial = shaderMaterial;
    this.properties = properties;
    this.uniformProperties = uniformProperties;
    this.layout = layout;
    this.buffer = new UIPackedInstanceBuffer(instancedGeometry, layout, initialCapacity);

    this.transformField = resolvePackedField(layout, BUILTIN_TRANSFORM);
    this.visibilityField = resolvePackedField(layout, BUILTIN_VISIBILITY);
    this.blendField = resolvePackedField(layout, BUILTIN_BLEND);
    this.hslField = resolvePackedField(layout, BUILTIN_HSL);
    const maskFields: { field: PackedField; offset: number }[] = [];
    let maskOffset = 0;
    for (const { name } of mask?.program.fields ?? []) {
      const field = resolvePackedField(layout, name);
      maskFields.push({ field, offset: maskOffset });
      maskOffset += field.columns.reduce((sum, { size }) => sum + size, 0);
    }
    this.maskFields = maskFields;

    this.depthComponent = resolvePackedComponent(this.transformField, TRANSFORM_DEPTH_OFFSET);
    this.visibilityComponent = resolvePackedComponent(this.visibilityField, 0);

    this.vertexAttributeCount =
      Object.keys(INSTANCED_PLANE_GEOMETRY.attributes).length + layout.attributeSizes.length;
    this.vertexAttributeSubject = `UIGenericInstancedPlane.onBeforeRender.properties (${Object.keys(
      varyingProperties,
    ).join(", ")})`;
    this.varyingRowCount = varyingRowCount;
    this.onBeforeRender = this.onBeforeRenderInternal;

    this.writeUniforms();
  }

  public get instancesCount(): number {
    return this.buffer.count;
  }

  /**
   * Sum of the versions of the textures the plane samples. It grows when a texture is uploaded
   * again, as when an image finishes loading or a canvas is redrawn.
   */
  public get textureVersion(): number {
    let version = 0;
    const uniforms = this.shaderMaterial.uniforms;
    for (const name in uniforms) {
      const value: unknown = uniforms[name].value;
      if (value instanceof Texture) {
        version += value.version;
      }
    }
    return version;
  }

  /**
   * Never hit. The planes are instances the geometry does not hold, so a raycaster of the scene
   * the layer is shown in would hit the base quad instead.
   */
  public override raycast(): void {
    return;
  }

  /** Elements at [index, end) are shifted right */
  public insertAt(
    index: number,
    properties: Record<string, GLProperty>,
    transform: Matrix4,
    visibility: boolean,
    blend: number,
    hsl: HSLAdjustment,
    mask: Readonly<Float32Array> | null,
  ): void {
    if (index < 0 || index > this.instancesCount) {
      throw new Error(
        `UIGenericInstancedPlane.insertAt.index: out of bounds (index=${index}, count=${this.instancesCount})`,
      );
    }

    this.buffer.insert(index);
    this.buffer.write(index, this.transformField, transform.elements);
    this.writeVisibility(index, visibility);
    this.writeBlend(index, blend);
    this.writeHSL(index, hsl);
    this.writeProperties(index, properties);
    if (mask !== null) {
      this.writeMask(index, mask);
    }

    if (visibility) {
      this.setVisibleInstancesCount(this.visibleInstancesCount + 1);
    }
  }

  /** Elements at [index + 1, end) are shifted left */
  public removeAt(index: number): void {
    this.assertIndex(index, "removeAt");

    if (this.readVisibility(index)) {
      this.setVisibleInstancesCount(this.visibleInstancesCount - 1);
    }

    this.buffer.remove(index);
  }

  public setPropertiesAt(index: number, properties: Record<string, GLProperty>): void {
    this.assertIndex(index, "setPropertiesAt");

    this.writeProperties(index, properties);
  }

  public setTransformAt(index: number, transform: Matrix4): void {
    this.assertIndex(index, "setTransformAt");

    this.buffer.write(index, this.transformField, transform.elements);
  }

  public setVisibilityAt(index: number, visible: boolean): void {
    this.assertIndex(index, "setVisibilityAt");

    if (this.readVisibility(index) === visible) {
      return;
    }

    this.writeVisibility(index, visible);
    this.setVisibleInstancesCount(this.visibleInstancesCount + (visible ? 1 : -1));
  }

  /** @param blend 1 composites over the destination, 0 adds to it */
  public setBlendAt(index: number, blend: number): void {
    this.assertIndex(index, "setBlendAt");

    this.writeBlend(index, blend);
  }

  public setHSLAt(index: number, hsl: HSLAdjustment): void {
    this.assertIndex(index, "setHSLAt");

    this.writeHSL(index, hsl);
  }

  /** Throws if the plane is not masked */
  public setMaskAt(index: number, mask: Readonly<Float32Array>): void {
    this.assertIndex(index, "setMaskAt");

    this.writeMask(index, mask);
  }

  public getDepthAt(index: number): number {
    this.assertIndex(index, "getDepthAt");

    return this.buffer.read(index, this.depthComponent);
  }

  /** Appends the instances of `other`, which is left empty */
  public merge(other: UIGenericInstancedPlane): void {
    this.takeTail(other, 0);
  }

  /** Moves the instances [atIndex, end) into a new plane and returns it */
  public split(atIndex: number): UIGenericInstancedPlane {
    if (atIndex <= 0 || atIndex >= this.instancesCount) {
      throw new Error(
        `UIGenericInstancedPlane.split.atIndex: must be in range (0, count) (atIndex=${atIndex}, count=${this.instancesCount})`,
      );
    }

    const newPlane = new UIGenericInstancedPlane(
      this.source,
      cloneGLProperties(this.properties),
      this.transparency,
      this.mask,
      this.layerOutput,
      this.instancesCount - atIndex,
    );

    newPlane.takeTail(this, atIndex);
    return newPlane;
  }

  /**
   * Whether the plane is empty and builds the same shader as a plane of these parameters, so it
   * can take their textures and other uniform values through {@link rebind}
   */
  public canRebind(
    source: string,
    properties: Record<string, GLProperty>,
    transparency: UITransparencyMode,
    mask: PlaneMaskVariant | null,
  ): boolean {
    return (
      this.instancesCount === 0 &&
      this.source === source &&
      this.transparency === transparency &&
      (this.mask?.program ?? null) === (mask?.program ?? null) &&
      arePropertiesSameShape(this.properties, properties)
    );
  }

  /**
   * Takes the uniform values of the properties and the mask texture of another plane of the same
   * shader. The material and its program stay.
   * @throws If {@link canRebind} is false for the parameters
   */
  public rebind(
    source: string,
    properties: Record<string, GLProperty>,
    transparency: UITransparencyMode,
    mask: PlaneMaskVariant | null,
  ): void {
    if (!this.canRebind(source, properties, transparency, mask)) {
      throw new Error(
        `UIGenericInstancedPlane.rebind: the plane is not empty or of another shader`,
      );
    }
    this.properties = cloneGLProperties(properties);
    this.uniformProperties = {};
    for (const name in this.properties) {
      if (!this.properties[name].glslTypeInfo.instantiable) {
        this.uniformProperties[name] = this.properties[name];
      }
    }
    if (this.mask !== null && mask !== null) {
      this.mask.samplerTexture = mask.samplerTexture;
      const maskUniform = this.shaderMaterial.uniforms[MASK_TEXTURE_UNIFORM] as
        { value: unknown } | undefined;
      if (maskUniform !== undefined) {
        maskUniform.value = mask.samplerTexture;
      }
    }
    this.writeUniforms();
  }

  public isCompatibleWith(
    source: string,
    properties: Record<string, GLProperty>,
    transparency: UITransparencyMode,
    mask: PlaneMaskVariant | null,
  ): boolean {
    return (
      this.source === source &&
      this.transparency === transparency &&
      isSameMaskVariant(this.mask, mask) &&
      arePropertiesPartiallyCompatible(this.properties, properties)
    );
  }

  /**
   * Whether another plane can be merged into this one. It needs the same:
   * - shader source, transparency and mask variant
   * - attribute layout
   * - uniform values
   */
  public canMerge(other: UIGenericInstancedPlane): boolean {
    return (
      this.source === other.source &&
      this.transparency === other.transparency &&
      isSameMaskVariant(this.mask, other.mask) &&
      this.layout.signature === other.layout.signature &&
      arePropertiesPartiallyCompatible(this.uniformProperties, other.uniformProperties) &&
      arePropertiesPartiallyCompatible(other.uniformProperties, this.uniformProperties)
    );
  }

  public destroy(): void {
    this.instancedGeometry.dispose();
    this.shaderMaterial.dispose();
  }

  private assertIndex(index: number, method: string): void {
    if (index < 0 || index >= this.instancesCount) {
      throw new Error(
        `UIGenericInstancedPlane.${method}.index: out of bounds (index=${index}, count=${this.instancesCount})`,
      );
    }
  }

  /** Moves the instances [fromIndex, end) of another plane to the end of this one */
  private takeTail(source: UIGenericInstancedPlane, fromIndex: number): void {
    let visibleCount = 0;
    for (let i = fromIndex; i < source.instancesCount; i++) {
      if (source.readVisibility(i)) {
        visibleCount++;
      }
    }
    this.buffer.takeTail(source.buffer, fromIndex);
    this.setVisibleInstancesCount(this.visibleInstancesCount + visibleCount);
    source.setVisibleInstancesCount(source.visibleInstancesCount - visibleCount);
  }

  private writeProperties(index: number, properties: Record<string, GLProperty>): void {
    for (const name in properties) {
      const { value, glslTypeInfo } = properties[name];

      if (glslTypeInfo.instantiable) {
        /* The layout of the plane decides, so a plain Matrix3 fits an affine field too */
        const affine = this.properties[name].glslTypeInfo.affine === true;
        writePropertyToArray(value, TEMP_FIELD_VALUES, 0, affine);
        this.buffer.write(index, resolvePackedField(this.layout, name), TEMP_FIELD_VALUES);
      } else {
        const uniform = resolvePropertyUniform(name, this.shaderMaterial);
        uniform.value = value;
        this.shaderMaterial.uniformsNeedUpdate = true;
      }
    }
  }

  /** Shows the mesh while it has visible instances */
  private setVisibleInstancesCount(count: number): void {
    this.visibleInstancesCount = count;
    this.visible = count > 0;
  }

  private readVisibility(index: number): boolean {
    return this.buffer.read(index, this.visibilityComponent) >= 0.5;
  }

  private writeVisibility(index: number, visibility: boolean): void {
    TEMP_FIELD_VALUES[0] = visibility ? 1 : 0;
    this.buffer.write(index, this.visibilityField, TEMP_FIELD_VALUES);
  }

  private writeBlend(index: number, blend: number): void {
    TEMP_FIELD_VALUES[0] = blend;
    this.buffer.write(index, this.blendField, TEMP_FIELD_VALUES);
  }

  private writeHSL(index: number, hsl: HSLAdjustment): void {
    TEMP_FIELD_VALUES[0] = hsl.h;
    TEMP_FIELD_VALUES[1] = hsl.s;
    TEMP_FIELD_VALUES[2] = hsl.l;
    this.buffer.write(index, this.hslField, TEMP_FIELD_VALUES);
  }

  private writeMask(index: number, mask: Readonly<Float32Array>): void {
    if (this.mask === null) {
      throw new Error(`UIGenericInstancedPlane.writeMask: plane is not masked`);
    }
    for (const { field, offset } of this.maskFields) {
      this.buffer.write(index, field, mask.subarray(offset));
    }
  }

  /** Writes the values of the uniform properties into the material */
  private writeUniforms(): void {
    for (const name in this.uniformProperties) {
      const { value } = this.uniformProperties[name];
      const uniform = resolvePropertyUniform(name, this.shaderMaterial);
      uniform.value = value;
    }
    this.shaderMaterial.uniformsNeedUpdate = true;
  }

  private readonly onBeforeRenderInternal = (renderer: WebGLRenderer): void => {
    assertVertexAttributeBudget(renderer, this.vertexAttributeCount, this.vertexAttributeSubject);
    assertVaryingBudget(renderer, this.varyingRowCount, this.vertexAttributeSubject);
  };
}

import type { Matrix4, Object3D, Scene } from "three";
import { Matrix3 } from "three";

import type { UIColorOutput } from "../../UIColorOutput.js";
import type { UITransparencyMode } from "../../UITransparencyMode.js";
import type { GLProperty, HSLAdjustment, PlaneMask, UIProperty } from "../shared.js";
import {
  cloneGLProperties,
  cloneProperties,
  convertUIPropertiesToGLProperties,
  extractZIndex,
  isSameMaskVariant,
} from "../shared.js";
import { UIGenericInstancedPlane } from "../UIGenericInstancedPlane/UIGenericInstancedPlane.js";
import type { PlaneDescriptor, PlaneState } from "./UIGenericPlaneRegistry.Internal.js";

/**
 * Manages shader plane instances with automatic batching based on zIndex order.
 *
 * Uses dirty/flush pattern:
 * - Mutations update internal state and mark dirty
 * - flush() applies all pending changes to GPU representation
 * - setVisibility is immediate (doesn't affect structure)
 *
 * Ordered objects, such as particle emitters, are placed by depth on the same scale as plane
 * zIndex; an object is above a plane of equal depth. No mesh spans the depth of an ordered object,
 * so the object gets a renderOrder between the meshes below and above it.
 *
 * @internal
 */
export class UIPlaneRegistry {
  private readonly scene: Scene;
  private readonly colorOutput: UIColorOutput;

  private readonly handlerToState: Map<number, PlaneState> = new Map();
  private lastHandler = 0;

  private readonly orderedMeshes: UIGenericInstancedPlane[] = [];
  private readonly handlerToDescriptor: Map<number, PlaneDescriptor> = new Map();
  private readonly objectToDepth: Map<Object3D, number> = new Map();

  private readonly pendingCreate: Set<number> = new Set();
  private readonly pendingDelete: Set<number> = new Set();
  private readonly pendingRelocate: Set<number> = new Set();
  private needsFlush = false;
  private revisionInternal = 0;

  /**
   * @param scene Scene the planes are added to
   * @param colorOutput Color the layer of the planes writes
   */
  constructor(scene: Scene, colorOutput: UIColorOutput) {
    this.scene = scene;
    this.colorOutput = colorOutput;
  }

  /** Grows with every change of the planes or of the ordered objects */
  public get revision(): number {
    return this.revisionInternal;
  }

  /** Sum of the versions of the textures sampled by the planes, see UIGenericInstancedPlane */
  public get textureVersion(): number {
    let version = 0;
    for (const mesh of this.orderedMeshes) {
      version += mesh.textureVersion;
    }
    return version;
  }

  /**
   * Creates plane with given shader and properties.
   * Properties and transform are cloned; originals can be safely modified.
   * Changes are pending until flush() is called.
   * @returns Plane handler for subsequent operations
   */
  public createPlane(
    source: string,
    properties: Record<string, UIProperty>,
    transform: Matrix4,
    visibility: boolean,
    transparency: UITransparencyMode,
    blend: number,
    hsl: HSLAdjustment,
  ): number {
    this.revisionInternal++;
    const handler = this.lastHandler++;
    const glProperties = convertUIPropertiesToGLProperties(cloneProperties(properties));
    const zIndex = extractZIndex(transform);

    const state: PlaneState = {
      source,
      properties: glProperties,
      transform: transform.clone(),
      visibility,
      transparency,
      blend,
      hsl: { h: hsl.h, s: hsl.s, l: hsl.l },
      mask: null,
      zIndex,
    };

    this.handlerToState.set(handler, state);
    this.pendingCreate.add(handler);
    this.needsFlush = true;

    return handler;
  }

  /**
   * Removes plane. Changes are pending until flush() is called.
   */
  public destroyPlane(handler: number): void {
    this.revisionInternal++;
    if (!this.handlerToState.has(handler)) {
      throw new Error(
        `UIPlaneRegistry.destroyPlane: handler ${handler} not found; its element may be destroyed`,
      );
    }

    this.handlerToState.delete(handler);

    if (this.pendingCreate.has(handler)) {
      this.pendingCreate.delete(handler);
      return;
    }

    this.pendingRelocate.delete(handler);

    this.pendingDelete.add(handler);
    this.needsFlush = true;
  }

  /**
   * Updates plane properties.
   * Values are copied; originals can be safely modified.
   * If texture changes, element will be relocated on flush().
   * Instantiable properties are applied immediately.
   */
  public setProperties(handler: number, properties: Record<string, UIProperty>): void {
    this.revisionInternal++;
    const state = this.resolveState(handler);
    const glProperties = convertUIPropertiesToGLProperties(properties);

    let textureChanged = false;
    for (const name in glProperties) {
      const newProp = glProperties[name];
      const oldProp = state.properties[name] as GLProperty | undefined;
      if (oldProp === undefined) {
        throw new Error(
          `UIPlaneRegistry.setProperties.properties: unknown property "${name}" for handler ${handler}`,
        );
      }

      if (!newProp.glslTypeInfo.instantiable) {
        if (oldProp.value !== newProp.value) {
          textureChanged = true;
        }
      }

      state.properties[name] = {
        value: newProp.value,
        // A mat3 field keeps the layout it was created with for any Matrix3, affine or full,
        // see UIAffineMatrix3; the element stays in its batch
        glslTypeInfo:
          oldProp.glslTypeInfo.glslTypeName === "mat3" && newProp.value instanceof Matrix3
            ? oldProp.glslTypeInfo
            : newProp.glslTypeInfo,
      };
    }

    if (textureChanged && !this.pendingCreate.has(handler)) {
      this.pendingRelocate.add(handler);
      this.needsFlush = true;
    } else {
      const descriptor = this.handlerToDescriptor.get(handler);
      if (descriptor) {
        descriptor.mesh.setPropertiesAt(descriptor.instanceIndex, glProperties);
      }
    }
  }

  /**
   * Updates plane transform matrix.
   * Matrix is copied; original can be safely modified.
   * If zIndex changes, element will be relocated on flush().
   */
  public setTransform(handler: number, transform: Matrix4): void {
    this.revisionInternal++;
    const state = this.resolveState(handler);
    const newZIndex = extractZIndex(transform);
    const oldZIndex = state.zIndex;

    state.transform.copy(transform);
    state.zIndex = newZIndex;

    if (oldZIndex !== newZIndex && !this.pendingCreate.has(handler)) {
      this.pendingRelocate.add(handler);
      this.needsFlush = true;
    } else {
      const descriptor = this.handlerToDescriptor.get(handler);
      if (descriptor) {
        descriptor.mesh.setTransformAt(descriptor.instanceIndex, transform);
      }
    }
  }

  /**
   * Updates plane visibility.
   * This is applied immediately (doesn't affect batching structure).
   */
  public setVisibility(handler: number, visibility: boolean): void {
    this.revisionInternal++;
    const state = this.resolveState(handler);
    state.visibility = visibility;

    const descriptor = this.handlerToDescriptor.get(handler);
    if (descriptor) {
      descriptor.mesh.setVisibilityAt(descriptor.instanceIndex, visibility);
    }
  }

  /**
   * Updates plane blend factor (1 = normal over, 0 = additive).
   * This is applied immediately (doesn't affect batching structure).
   */
  public setBlend(handler: number, blend: number): void {
    this.revisionInternal++;
    const state = this.resolveState(handler);
    state.blend = blend;

    const descriptor = this.handlerToDescriptor.get(handler);
    if (descriptor) {
      descriptor.mesh.setBlendAt(descriptor.instanceIndex, blend);
    }
  }

  /**
   * Updates plane HSL adjustment (hue in turns, saturation multiplier, lightness offset).
   * This is applied immediately (doesn't affect batching structure).
   */
  public setHSL(handler: number, hsl: HSLAdjustment): void {
    this.revisionInternal++;
    const state = this.resolveState(handler);
    state.hsl.h = hsl.h;
    state.hsl.s = hsl.s;
    state.hsl.l = hsl.l;

    const descriptor = this.handlerToDescriptor.get(handler);
    if (descriptor) {
      descriptor.mesh.setHSLAt(descriptor.instanceIndex, hsl);
    }
  }

  /**
   * Updates plane mask; null removes it. Data is copied.
   * Each mask program, together with the texture it samples, is a shader variant of its own, so
   * a change of either relocates the element on flush(). A change of the data alone is applied
   * immediately.
   */
  public setMask(handler: number, mask: Readonly<PlaneMask> | null): void {
    this.revisionInternal++;
    const state = this.resolveState(handler);
    const previous = state.mask;
    const variantChanged = !isSameMaskVariant(previous, mask);

    if (mask === null) {
      state.mask = null;
    } else if (previous?.program === mask.program) {
      previous.data.set(mask.data);
      previous.samplerTexture = mask.samplerTexture;
    } else {
      state.mask = {
        program: mask.program,
        data: new Float32Array(mask.data),
        samplerTexture: mask.samplerTexture,
      };
    }

    if (variantChanged) {
      if (!this.pendingCreate.has(handler)) {
        this.pendingRelocate.add(handler);
        this.needsFlush = true;
      }
      return;
    }

    if (state.mask !== null) {
      const descriptor = this.handlerToDescriptor.get(handler);
      if (descriptor && !this.pendingRelocate.has(handler)) {
        descriptor.mesh.setMaskAt(descriptor.instanceIndex, state.mask.data);
      }
    }
  }

  /**
   * Updates plane transparency mode.
   * Element will be relocated on flush() if transparency changes.
   */
  public setTransparency(handler: number, transparency: UITransparencyMode): void {
    const state = this.resolveState(handler);

    if (state.transparency === transparency) {
      return;
    }
    this.revisionInternal++;

    state.transparency = transparency;

    if (!this.pendingCreate.has(handler)) {
      this.pendingRelocate.add(handler);
      this.needsFlush = true;
    }
  }

  /**
   * Adds an object drawn between planes at the given depth.
   * Its renderOrder is managed by the registry. Changes are pending until flush() is called.
   */
  public insertOrderedObject(object: Object3D, depth: number): void {
    this.revisionInternal++;
    if (this.objectToDepth.has(object)) {
      throw new Error(
        `UIPlaneRegistry.insertOrderedObject: object ${object.id} is already inserted`,
      );
    }

    this.objectToDepth.set(object, depth);
    this.scene.add(object);
    this.needsFlush = true;
  }

  /**
   * Moves an ordered object to the given depth.
   * Changes are pending until flush() is called.
   */
  public setOrderedObjectDepth(object: Object3D, depth: number): void {
    const currentDepth = this.objectToDepth.get(object);
    if (currentDepth === undefined) {
      throw new Error(
        `UIPlaneRegistry.setOrderedObjectDepth: object ${object.id} not found; it may be removed already`,
      );
    }

    if (currentDepth !== depth) {
      this.objectToDepth.set(object, depth);
      this.needsFlush = true;
      this.revisionInternal++;
    }
  }

  /**
   * Removes an ordered object; the meshes it separated merge back on flush().
   */
  public removeOrderedObject(object: Object3D): void {
    this.revisionInternal++;
    if (!this.objectToDepth.delete(object)) {
      throw new Error(
        `UIPlaneRegistry.removeOrderedObject: object ${object.id} not found; it may be removed already`,
      );
    }

    this.scene.remove(object);
    this.needsFlush = true;
  }

  /**
   * Apply all pending changes to GPU representation.
   * Call this before rendering.
   */
  public flush(): void {
    if (!this.needsFlush) {
      return;
    }

    this.processDeletes();
    this.processRelocates();
    this.processCreates();
    this.splitAtObjects();
    this.mergeCompatibleNeighbors();
    this.cleanupEmptyMeshes();
    this.syncSceneOrder();

    this.pendingCreate.clear();
    this.pendingDelete.clear();
    this.pendingRelocate.clear();
    this.needsFlush = false;
  }

  /**
   * Removes all meshes from the scene and frees their GPU resources.
   * Textures and ordered objects are left to their owners.
   */
  public destroy(): void {
    for (const mesh of this.orderedMeshes) {
      this.scene.remove(mesh);
      mesh.destroy();
    }
    this.orderedMeshes.length = 0;
    this.handlerToState.clear();
    this.handlerToDescriptor.clear();
    this.objectToDepth.clear();
    this.pendingCreate.clear();
    this.pendingDelete.clear();
    this.pendingRelocate.clear();
    this.needsFlush = false;
  }

  private processDeletes(): void {
    for (const handler of this.pendingDelete) {
      const descriptor = this.handlerToDescriptor.get(handler);
      if (!descriptor) {
        continue;
      }

      const { mesh, instanceIndex } = descriptor;

      mesh.removeAt(instanceIndex);
      this.shiftHandlerIndices(mesh, instanceIndex + 1, -1);
      this.handlerToDescriptor.delete(handler);
    }
  }

  private processRelocates(): void {
    for (const handler of this.pendingRelocate) {
      const descriptor = this.handlerToDescriptor.get(handler);
      if (!descriptor) {
        continue;
      }

      const { mesh, instanceIndex } = descriptor;

      mesh.removeAt(instanceIndex);
      this.shiftHandlerIndices(mesh, instanceIndex + 1, -1);
      this.handlerToDescriptor.delete(handler);

      this.pendingCreate.add(handler);
    }
  }

  private processCreates(): void {
    if (this.pendingCreate.size === 0) {
      return;
    }

    const toCreate: { handler: number; state: PlaneState }[] = [];
    for (const handler of this.pendingCreate) {
      const state = this.handlerToState.get(handler);
      if (state) {
        toCreate.push({ handler, state });
      }
    }

    toCreate.sort((a, b) => a.state.zIndex - b.state.zIndex);

    for (let i = 1; i < toCreate.length; i++) {
      if (toCreate[i].state.zIndex === toCreate[i - 1].state.zIndex) {
        throw new Error(
          `UIPlaneRegistry.flush: duplicate zIndex=${toCreate[i].state.zIndex} ` +
            `for handlers ${toCreate[i - 1].handler} and ${toCreate[i].handler}`,
        );
      }
    }

    for (const { handler, state } of toCreate) {
      this.insertSingleElement(handler, state);
    }
  }

  private insertSingleElement(handler: number, state: PlaneState): void {
    const { source, properties, transform, visibility, transparency, blend, hsl, mask, zIndex } =
      state;
    const maskData = mask?.data ?? null;

    let newMeshIndex = this.orderedMeshes.length;

    for (let i = 0; i < this.orderedMeshes.length; i++) {
      const mesh = this.orderedMeshes[i];
      if (mesh.instancesCount === 0) {
        continue;
      }

      const meshMinZ = mesh.getZIndexAt(0);
      const meshMaxZ = mesh.getZIndexAt(mesh.instancesCount - 1);

      if (zIndex < meshMinZ) {
        newMeshIndex = i;
        break;
      }

      if (zIndex <= meshMaxZ) {
        if (mesh.isCompatibleWith(source, properties, transparency, mask)) {
          const instanceIndex = this.findInstanceIndexInMesh(mesh, zIndex);
          mesh.insertAt(instanceIndex, properties, transform, visibility, blend, hsl, maskData);
          this.shiftHandlerIndices(mesh, instanceIndex, 1);
          this.handlerToDescriptor.set(handler, { mesh, instanceIndex });
          return;
        }

        const splitIndex = this.findInstanceIndexInMesh(mesh, zIndex);

        if (splitIndex === 0) {
          newMeshIndex = i;
        } else if (splitIndex >= mesh.instancesCount) {
          newMeshIndex = i + 1;
        } else {
          this.splitMeshAt(i, mesh, splitIndex);
          newMeshIndex = i + 1;
        }
        break;
      }

      newMeshIndex = i + 1;
    }

    const mesh = new UIGenericInstancedPlane(
      source,
      cloneGLProperties(properties),
      transparency,
      mask,
      this.colorOutput,
    );
    mesh.insertAt(0, properties, transform, visibility, blend, hsl, maskData);

    this.orderedMeshes.splice(newMeshIndex, 0, mesh);
    this.scene.add(mesh);

    this.handlerToDescriptor.set(handler, { mesh, instanceIndex: 0 });
  }

  /**
   * Split an existing mesh at the given instance index, inserting the tail half as a
   * new mesh immediately after it in render order. Descriptors are remapped to follow
   * their instances into the new mesh.
   */
  private splitMeshAt(meshIndex: number, mesh: UIGenericInstancedPlane, splitIndex: number): void {
    const tail = mesh.split(splitIndex);

    for (const descriptor of this.handlerToDescriptor.values()) {
      if (descriptor.mesh === mesh && descriptor.instanceIndex >= splitIndex) {
        descriptor.mesh = tail;
        descriptor.instanceIndex -= splitIndex;
      }
    }

    this.orderedMeshes.splice(meshIndex + 1, 0, tail);
    this.scene.add(tail);
  }

  /**
   * Splits every mesh that spans the depth of an ordered object. Runs after all inserts, since
   * an object may move into a mesh whose planes stayed in place.
   */
  private splitAtObjects(): void {
    for (const depth of this.objectToDepth.values()) {
      for (let i = 0; i < this.orderedMeshes.length; i++) {
        const mesh = this.orderedMeshes[i];
        if (mesh.instancesCount < 2) {
          continue;
        }

        if (mesh.getZIndexAt(0) <= depth && depth < mesh.getZIndexAt(mesh.instancesCount - 1)) {
          this.splitMeshAt(i, mesh, this.findInstanceIndexInMesh(mesh, depth));
          break;
        }
      }
    }
  }

  private hasObjectBetween(minZ: number, maxZ: number): boolean {
    for (const depth of this.objectToDepth.values()) {
      if (minZ <= depth && depth < maxZ) {
        return true;
      }
    }
    return false;
  }

  private mergeCompatibleNeighbors(): void {
    let i = 0;
    while (i < this.orderedMeshes.length - 1) {
      const left = this.orderedMeshes[i];
      const right = this.orderedMeshes[i + 1];

      if (left.instancesCount === 0 || right.instancesCount === 0) {
        i++;
        continue;
      }

      const leftMaxZ = left.getZIndexAt(left.instancesCount - 1);
      const rightMinZ = right.getZIndexAt(0);

      if (
        leftMaxZ < rightMinZ &&
        !this.hasObjectBetween(leftMaxZ, rightMinZ) &&
        left.canMerge(right)
      ) {
        const indexOffset = left.instancesCount;
        left.merge(right);
        this.remapHandlersAfterMerge(right, left, indexOffset);

        this.scene.remove(right);
        right.destroy();
        this.orderedMeshes.splice(i + 1, 1);

        continue;
      }

      i++;
    }
  }

  private cleanupEmptyMeshes(): void {
    for (let i = this.orderedMeshes.length - 1; i >= 0; i--) {
      const mesh = this.orderedMeshes[i];
      if (mesh.instancesCount === 0) {
        this.scene.remove(mesh);
        mesh.destroy();
        this.orderedMeshes.splice(i, 1);
      }
    }
  }

  private resolveState(handler: number): PlaneState {
    const state = this.handlerToState.get(handler);
    if (!state) {
      throw new Error(
        `UIPlaneRegistry.resolveState: handler ${handler} not found; its element may be destroyed`,
      );
    }
    return state;
  }

  private findInstanceIndexInMesh(mesh: UIGenericInstancedPlane, zIndex: number): number {
    for (let i = 0; i < mesh.instancesCount; i++) {
      if (mesh.getZIndexAt(i) > zIndex) {
        return i;
      }
    }
    return mesh.instancesCount;
  }

  private shiftHandlerIndices(
    mesh: UIGenericInstancedPlane,
    fromIndex: number,
    delta: number,
  ): void {
    for (const descriptor of this.handlerToDescriptor.values()) {
      if (descriptor.mesh === mesh && descriptor.instanceIndex >= fromIndex) {
        descriptor.instanceIndex += delta;
      }
    }
  }

  private remapHandlersAfterMerge(
    fromMesh: UIGenericInstancedPlane,
    toMesh: UIGenericInstancedPlane,
    indexOffset: number,
  ): void {
    for (const descriptor of this.handlerToDescriptor.values()) {
      if (descriptor.mesh === fromMesh) {
        descriptor.mesh = toMesh;
        descriptor.instanceIndex += indexOffset;
      }
    }
  }

  private syncSceneOrder(): void {
    this.orderedMeshes.sort((a, b) => {
      const aZ = a.instancesCount > 0 ? a.getZIndexAt(0) : 0;
      const bZ = b.instancesCount > 0 ? b.getZIndexAt(0) : 0;
      return aZ - bZ;
    });

    const objects = [...this.objectToDepth].sort((a, b) => a[1] - b[1]);
    let objectIndex = 0;
    let renderOrder = 0;

    for (const mesh of this.orderedMeshes) {
      const meshZ = mesh.instancesCount > 0 ? mesh.getZIndexAt(0) : 0;
      while (objectIndex < objects.length && objects[objectIndex][1] < meshZ) {
        objects[objectIndex++][0].renderOrder = renderOrder++;
      }
      mesh.renderOrder = renderOrder++;
    }

    while (objectIndex < objects.length) {
      objects[objectIndex++][0].renderOrder = renderOrder++;
    }
  }
}

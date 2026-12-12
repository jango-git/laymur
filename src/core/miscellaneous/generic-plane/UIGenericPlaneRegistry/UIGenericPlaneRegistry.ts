import type { Group, Matrix4, Object3D } from "three";
import { Matrix3 } from "three";

import { isRenderable } from "../../renderables.js";
import type { UITransparencyMode } from "../../UITransparencyMode.js";
import type {
  GLProperty,
  HSLAdjustment,
  PlaneLayerOutput,
  PlaneMask,
  UIProperty,
} from "../shared.js";
import {
  cloneGLProperties,
  cloneProperties,
  convertUIPropertiesToGLProperties,
  extractDepth,
  isSameMaskVariant,
} from "../shared.js";
import { UIGenericInstancedPlane } from "../UIGenericInstancedPlane/UIGenericInstancedPlane.js";
import type { PlaneDescriptor, PlaneState } from "./UIGenericPlaneRegistry.Internal.js";

/**
 * Batches shader planes into instanced meshes in depth order.
 *
 * Changes that can move a plane to another mesh wait for flush():
 * - creating or destroying a plane
 * - a change of depth, texture, transparency, mask program or sampled mask texture
 * - inserting, moving or removing an ordered object
 *
 * Other changes are written into the mesh at once.
 *
 * A plane that needs a mesh of its own takes a mesh emptied in the same flush, if one builds the
 * same shader, instead of a new one. Its material keeps the program, which three.js would delete
 * with the material of the last mesh using it.
 *
 * Ordered objects, such as particle emitters and the objects of `UIObjectElement`, are placed by
 * depth on the same scale as planes. An object is above a plane of equal depth. No mesh spans the
 * depth of an ordered object, so every plane mesh and every object takes a slot of the draw order.
 * A mesh draws with its slot as renderOrder. The renderables inside an object share its slot and
 * are drawn in the order of the scene graph, also those added after the object was inserted.
 * Groups inside an object would give their meshes a group order of their own in three.js, so
 * they get that of the parent of the planes.
 *
 * @internal
 */
export class UIPlaneRegistry {
  private readonly parent: Object3D;
  private readonly layerOutput: PlaneLayerOutput;

  private readonly handlerToState: Map<number, PlaneState> = new Map();
  private lastHandler = 0;

  private readonly orderedMeshes: UIGenericInstancedPlane[] = [];
  private readonly handlerToDescriptor: Map<number, PlaneDescriptor> = new Map();
  private readonly objectToDepth: Map<Object3D, number> = new Map();
  /** Draw order slot of each ordered object, as of the last structural flush */
  private readonly objectToSlot: Map<Object3D, number> = new Map();

  private readonly pendingCreate: Set<number> = new Set();
  private readonly pendingDelete: Set<number> = new Set();
  private readonly pendingRelocate: Set<number> = new Set();
  private needsFlush = false;
  private versionInternal = 0;

  /**
   * @param parent Object the planes are added to
   */
  constructor(parent: Object3D, layerOutput: PlaneLayerOutput) {
    this.parent = parent;
    this.layerOutput = layerOutput;
  }

  /** Grows with every change of the planes or of the ordered objects */
  public get version(): number {
    return this.versionInternal;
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
   * Properties and transform are cloned.
   * @returns Handler of the plane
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
    this.versionInternal++;
    const handler = this.lastHandler++;
    const glProperties = convertUIPropertiesToGLProperties(cloneProperties(properties));
    const depth = extractDepth(transform);

    const state: PlaneState = {
      source,
      properties: glProperties,
      transform: transform.clone(),
      visibility,
      transparency,
      blend,
      hsl: { h: hsl.h, s: hsl.s, l: hsl.l },
      mask: null,
      depth,
    };

    this.handlerToState.set(handler, state);
    this.pendingCreate.add(handler);
    this.needsFlush = true;

    return handler;
  }

  public destroyPlane(handler: number): void {
    this.versionInternal++;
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

  public setProperties(handler: number, properties: Record<string, UIProperty>): void {
    this.versionInternal++;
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
        /*
         * A mat3 field keeps the layout it was created with for any Matrix3, affine or full (see
         * UIAffineMatrix3), so the element stays in its batch
         */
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

  /** The matrix is copied */
  public setTransform(handler: number, transform: Matrix4): void {
    this.versionInternal++;
    const state = this.resolveState(handler);
    const newDepth = extractDepth(transform);
    const oldDepth = state.depth;

    state.transform.copy(transform);
    state.depth = newDepth;

    if (oldDepth !== newDepth && !this.pendingCreate.has(handler)) {
      this.pendingRelocate.add(handler);
      this.needsFlush = true;
    } else {
      const descriptor = this.handlerToDescriptor.get(handler);
      if (descriptor) {
        descriptor.mesh.setTransformAt(descriptor.instanceIndex, transform);
      }
    }
  }

  public setVisibility(handler: number, visibility: boolean): void {
    this.versionInternal++;
    const state = this.resolveState(handler);
    state.visibility = visibility;

    const descriptor = this.handlerToDescriptor.get(handler);
    if (descriptor) {
      descriptor.mesh.setVisibilityAt(descriptor.instanceIndex, visibility);
    }
  }

  /** @param blend 1 composites over the destination, 0 adds to it */
  public setBlend(handler: number, blend: number): void {
    this.versionInternal++;
    const state = this.resolveState(handler);
    state.blend = blend;

    const descriptor = this.handlerToDescriptor.get(handler);
    if (descriptor) {
      descriptor.mesh.setBlendAt(descriptor.instanceIndex, blend);
    }
  }

  public setHSL(handler: number, hsl: HSLAdjustment): void {
    this.versionInternal++;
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
   * Null removes the mask. The data is copied. Each mask program, together with the texture it
   * samples, is a shader variant of its own.
   */
  public setMask(handler: number, mask: Readonly<PlaneMask> | null): void {
    this.versionInternal++;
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

  public setTransparency(handler: number, transparency: UITransparencyMode): void {
    const state = this.resolveState(handler);

    if (state.transparency === transparency) {
      return;
    }
    this.versionInternal++;

    state.transparency = transparency;

    if (!this.pendingCreate.has(handler)) {
      this.pendingRelocate.add(handler);
      this.needsFlush = true;
    }
  }

  /**
   * Adds an object drawn between planes at the given depth. The renderOrder of the renderables
   * inside it, and of the groups inside it, is managed by the registry.
   */
  public insertOrderedObject(object: Object3D, depth: number): void {
    this.versionInternal++;
    if (this.objectToDepth.has(object)) {
      throw new Error(
        `UIPlaneRegistry.insertOrderedObject: object ${object.id} is already inserted`,
      );
    }

    this.objectToDepth.set(object, depth);
    this.parent.add(object);
    this.needsFlush = true;
  }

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
      this.versionInternal++;
    }
  }

  /** The meshes the object separated merge back on flush() */
  public removeOrderedObject(object: Object3D): void {
    this.versionInternal++;
    if (!this.objectToDepth.delete(object)) {
      throw new Error(
        `UIPlaneRegistry.removeOrderedObject: object ${object.id} not found; it may be removed already`,
      );
    }

    this.objectToSlot.delete(object);
    this.parent.remove(object);
    this.needsFlush = true;
  }

  /**
   * Applies all pending changes to the GPU representation, and the draw order to the renderables
   * of the ordered objects. Call it before rendering.
   */
  public flush(): void {
    if (this.needsFlush) {
      this.flushStructure();
    }
    for (const [object, slot] of this.objectToSlot) {
      this.applyObjectOrder(object, slot);
    }
  }

  /**
   * Removes all meshes from the scene and frees their GPU resources.
   * Textures and ordered objects are left to their owners.
   */
  public destroy(): void {
    for (const mesh of this.orderedMeshes) {
      this.parent.remove(mesh);
      mesh.destroy();
    }
    this.orderedMeshes.length = 0;
    this.handlerToState.clear();
    this.handlerToDescriptor.clear();
    this.objectToDepth.clear();
    this.objectToSlot.clear();
    this.pendingCreate.clear();
    this.pendingDelete.clear();
    this.pendingRelocate.clear();
    this.needsFlush = false;
  }

  private flushStructure(): void {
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

    toCreate.sort((a, b) => a.state.depth - b.state.depth);

    for (let i = 1; i < toCreate.length; i++) {
      if (toCreate[i].state.depth === toCreate[i - 1].state.depth) {
        throw new Error(
          `UIPlaneRegistry.flush: duplicate depth=${toCreate[i].state.depth} ` +
            `for handlers ${toCreate[i - 1].handler} and ${toCreate[i].handler}`,
        );
      }
    }

    for (const { handler, state } of toCreate) {
      this.insertSingleElement(handler, state);
    }
  }

  private insertSingleElement(handler: number, state: PlaneState): void {
    const { source, properties, transform, visibility, transparency, blend, hsl, mask, depth } =
      state;
    const maskData = mask?.data ?? null;

    let newMeshIndex = this.orderedMeshes.length;

    for (let i = 0; i < this.orderedMeshes.length; i++) {
      const mesh = this.orderedMeshes[i];
      if (mesh.instancesCount === 0) {
        continue;
      }

      const meshMinZ = mesh.getDepthAt(0);
      const meshMaxZ = mesh.getDepthAt(mesh.instancesCount - 1);

      if (depth < meshMinZ) {
        newMeshIndex = i;
        break;
      }

      if (depth <= meshMaxZ) {
        if (mesh.isCompatibleWith(source, properties, transparency, mask)) {
          const instanceIndex = this.findInstanceIndexInMesh(mesh, depth);
          mesh.insertAt(instanceIndex, properties, transform, visibility, blend, hsl, maskData);
          this.shiftHandlerIndices(mesh, instanceIndex, 1);
          this.handlerToDescriptor.set(handler, { mesh, instanceIndex });
          return;
        }

        const splitIndex = this.findInstanceIndexInMesh(mesh, depth);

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

    const emptyIndex = this.orderedMeshes.findIndex((candidate) =>
      candidate.canRebind(source, properties, transparency, mask),
    );
    let mesh: UIGenericInstancedPlane;
    if (emptyIndex >= 0) {
      mesh = this.orderedMeshes[emptyIndex];
      mesh.rebind(source, properties, transparency, mask);
      this.orderedMeshes.splice(emptyIndex, 1);
      if (emptyIndex < newMeshIndex) {
        newMeshIndex--;
      }
    } else {
      mesh = new UIGenericInstancedPlane(
        source,
        cloneGLProperties(properties),
        transparency,
        mask,
        this.layerOutput,
      );
      this.parent.add(mesh);
    }
    mesh.insertAt(0, properties, transform, visibility, blend, hsl, maskData);
    this.orderedMeshes.splice(newMeshIndex, 0, mesh);

    this.handlerToDescriptor.set(handler, { mesh, instanceIndex: 0 });
  }

  /**
   * Splits a mesh at an instance index and inserts the tail as a new mesh right after it in draw
   * order. Descriptors follow their instances into the new mesh.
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
    this.parent.add(tail);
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

        if (mesh.getDepthAt(0) <= depth && depth < mesh.getDepthAt(mesh.instancesCount - 1)) {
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

      const leftMaxZ = left.getDepthAt(left.instancesCount - 1);
      const rightMinZ = right.getDepthAt(0);

      if (
        leftMaxZ < rightMinZ &&
        !this.hasObjectBetween(leftMaxZ, rightMinZ) &&
        left.canMerge(right)
      ) {
        const indexOffset = left.instancesCount;
        left.merge(right);
        this.remapHandlersAfterMerge(right, left, indexOffset);

        this.parent.remove(right);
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
        this.parent.remove(mesh);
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

  private findInstanceIndexInMesh(mesh: UIGenericInstancedPlane, depth: number): number {
    for (let i = 0; i < mesh.instancesCount; i++) {
      if (mesh.getDepthAt(i) > depth) {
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
      const aZ = a.instancesCount > 0 ? a.getDepthAt(0) : 0;
      const bZ = b.instancesCount > 0 ? b.getDepthAt(0) : 0;
      return aZ - bZ;
    });

    const objects = [...this.objectToDepth].sort((a, b) => a[1] - b[1]);
    let objectIndex = 0;
    let slot = 0;

    for (const mesh of this.orderedMeshes) {
      const meshZ = mesh.instancesCount > 0 ? mesh.getDepthAt(0) : 0;
      while (objectIndex < objects.length && objects[objectIndex][1] < meshZ) {
        this.objectToSlot.set(objects[objectIndex++][0], slot++);
      }
      mesh.renderOrder = slot++;
    }

    while (objectIndex < objects.length) {
      this.objectToSlot.set(objects[objectIndex++][0], slot++);
    }
  }

  /**
   * Gives the renderables of an object renderOrders from its slot up to the next one, in the
   * order of the scene graph, and its groups the group order of the planes
   */
  private applyObjectOrder(object: Object3D, slot: number): void {
    let count = 0;
    object.traverse((child) => {
      if (isRenderable(child)) {
        count++;
      }
    });
    let index = 0;
    const groupOrder = this.parent.renderOrder;
    object.traverse((child) => {
      if (isRenderable(child)) {
        child.renderOrder = slot + index++ / count;
      } else if ((child as Partial<Group>).isGroup === true) {
        child.renderOrder = groupOrder;
      }
    });
  }
}

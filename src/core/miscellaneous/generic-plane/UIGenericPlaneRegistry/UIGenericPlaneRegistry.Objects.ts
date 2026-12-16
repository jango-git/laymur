import type { Group, Object3D } from "three";

import { isRenderable } from "../../renderables.js";

interface OrderedObjectState {
  depth: number;
  /** Draw order slot, null until the first structural flush after the insertion */
  slot: number | null;
}

/**
 * Objects drawn between the planes of a registry: their depths, their slots of the draw order and
 * the renderOrders of what is inside them. See UIPlaneRegistry for the rules.
 * @internal
 */
export class UIOrderedObjects {
  private readonly states: Map<Object3D, OrderedObjectState> = new Map();

  /** @param parent Object the ordered objects are added to */
  constructor(private readonly parent: Object3D) {}

  public insert(object: Object3D, depth: number): void {
    if (this.states.has(object)) {
      throw new Error(
        `UIPlaneRegistry.insertOrderedObject: object ${object.id} is already inserted`,
      );
    }
    this.states.set(object, { depth, slot: null });
    this.parent.add(object);
  }

  /** @returns Whether the depth changed */
  public setDepth(object: Object3D, depth: number): boolean {
    const state = this.states.get(object);
    if (state === undefined) {
      throw new Error(
        `UIPlaneRegistry.setOrderedObjectDepth: object ${object.id} not found; it may be removed already`,
      );
    }
    if (state.depth === depth) {
      return false;
    }
    state.depth = depth;
    return true;
  }

  public remove(object: Object3D): void {
    if (!this.states.delete(object)) {
      throw new Error(
        `UIPlaneRegistry.removeOrderedObject: object ${object.id} not found; it may be removed already`,
      );
    }
    this.parent.remove(object);
  }

  /** Forgets the objects, which stay under the parent */
  public clear(): void {
    this.states.clear();
  }

  public getDepths(): number[] {
    return [...this.states.values()].map(({ depth }) => depth);
  }

  /** Whether an object separates planes of these depths. An object is above a plane of equal depth. */
  public hasBetween(minZ: number, maxZ: number): boolean {
    for (const { depth } of this.states.values()) {
      if (minZ <= depth && depth < maxZ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Gives every object its slot of the draw order
   * @param meshDepths Lowest depth of each plane mesh, ascending
   * @returns Slot of each plane mesh
   */
  public assignSlots(meshDepths: readonly number[]): number[] {
    const sorted = [...this.states.values()].sort((a, b) => a.depth - b.depth);
    const meshSlots: number[] = [];
    let objectIndex = 0;
    let slot = 0;

    for (const meshDepth of meshDepths) {
      while (objectIndex < sorted.length && sorted[objectIndex].depth < meshDepth) {
        sorted[objectIndex++].slot = slot++;
      }
      meshSlots.push(slot++);
    }
    while (objectIndex < sorted.length) {
      sorted[objectIndex++].slot = slot++;
    }
    return meshSlots;
  }

  /** Writes the draw order into the renderables and groups inside the objects */
  public applyOrder(): void {
    for (const [object, { slot }] of this.states) {
      if (slot !== null) {
        this.applyObjectOrder(object, slot);
      }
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

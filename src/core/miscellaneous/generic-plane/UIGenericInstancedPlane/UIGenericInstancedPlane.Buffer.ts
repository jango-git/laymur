import type { InstancedBufferGeometry } from "three";
import { InstancedBufferAttribute } from "three";

import { growInstancedAttributes } from "../../instancedAttributes.js";
import type {
  PackedComponent,
  PackedField,
  PackedLayout,
} from "./UIGenericInstancedPlane.Layout.js";
import { packedAttributeName } from "./UIGenericInstancedPlane.Layout.js";

const CAPACITY_STEP = 4;

function roundCapacity(count: number): number {
  return Math.max(Math.ceil(count / CAPACITY_STEP), 1) * CAPACITY_STEP;
}

/**
 * Ordered instances stored in the packed attributes of a geometry, which it adds to the geometry
 * and grows as needed. It sets the instance count of the geometry. It knows where a field lies,
 * not what the field means.
 * @internal
 */
export class UIPackedInstanceBuffer {
  private readonly attributeNames: readonly string[];
  private attributes: readonly InstancedBufferAttribute[];
  private capacity: number;
  private countInternal = 0;

  /** @param initialCapacity Instances the buffer holds before it grows */
  constructor(
    private readonly geometry: InstancedBufferGeometry,
    private readonly layout: PackedLayout,
    initialCapacity: number,
  ) {
    this.capacity = roundCapacity(initialCapacity);
    this.attributeNames = [...layout.attributeSizes.keys()].map(packedAttributeName);
    this.attributes = layout.attributeSizes.map(
      (size) => new InstancedBufferAttribute(new Float32Array(this.capacity * size), size),
    );
    for (let i = 0; i < this.attributes.length; i++) {
      geometry.setAttribute(this.attributeNames[i], this.attributes[i]);
    }
    geometry.instanceCount = 0;
  }

  public get count(): number {
    return this.countInternal;
  }

  public read(index: number, { attributeIndex, componentOffset }: PackedComponent): number {
    const { array, itemSize } = this.attributes[attributeIndex];
    return array[index * itemSize + componentOffset];
  }

  /** @param values Flattened value of the field */
  public write(index: number, field: PackedField, values: ArrayLike<number>): void {
    for (const { attributeIndex, componentOffset, sourceOffset, size } of field.columns) {
      const attribute = this.attributes[attributeIndex];
      const offset = index * attribute.itemSize + componentOffset;
      for (let i = 0; i < size; i++) {
        attribute.array[offset + i] = values[sourceOffset + i];
      }
      attribute.needsUpdate = true;
    }
  }

  /** Makes room for an instance at the index, whose fields are to be written next */
  public insert(index: number): void {
    this.reserve(this.countInternal + 1);
    this.move(index, index + 1);
    this.setCount(this.countInternal + 1);
  }

  public remove(index: number): void {
    this.move(index + 1, index);
    this.setCount(this.countInternal - 1);
  }

  /** Moves the instances [fromIndex, end) of another buffer of the same layout to the end of this one */
  public takeTail(source: UIPackedInstanceBuffer, fromIndex: number): void {
    if (source.layout.signature !== this.layout.signature) {
      throw new Error(`UIPackedInstanceBuffer.takeTail.source: incompatible attribute layout`);
    }

    const taken = source.countInternal - fromIndex;
    this.reserve(this.countInternal + taken);
    for (let i = 0; i < this.attributes.length; i++) {
      const attribute = this.attributes[i];
      const { itemSize } = attribute;
      const sourceArray = source.attributes[i].array as Float32Array;
      (attribute.array as Float32Array).set(
        sourceArray.subarray(fromIndex * itemSize, source.countInternal * itemSize),
        this.countInternal * itemSize,
      );
      attribute.needsUpdate = true;
    }
    this.setCount(this.countInternal + taken);
    source.setCount(fromIndex);
  }

  private setCount(value: number): void {
    this.countInternal = value;
    this.geometry.instanceCount = value;
  }

  /** Copies the instances [fromIndex, end) to start at another index */
  private move(fromIndex: number, toIndex: number): void {
    if (fromIndex >= this.countInternal) {
      return;
    }
    for (const attribute of this.attributes) {
      const { itemSize } = attribute;
      (attribute.array as Float32Array).copyWithin(
        toIndex * itemSize,
        fromIndex * itemSize,
        this.countInternal * itemSize,
      );
      attribute.needsUpdate = true;
    }
  }

  private reserve(count: number): void {
    if (count <= this.capacity) {
      return;
    }
    this.capacity = roundCapacity(count);
    growInstancedAttributes(this.geometry, this.attributeNames, this.capacity);
    this.attributes = this.attributeNames.map(
      (name) => this.geometry.getAttribute(name) as InstancedBufferAttribute,
    );
  }
}

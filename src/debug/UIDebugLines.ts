import { InstancedInterleavedBuffer, InterleavedBufferAttribute } from "three";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";

import type { DebugColor } from "./UIDebugBuffer.js";
import { UIDebugBuffer } from "./UIDebugBuffer.js";

/** Start, end, start color and end color of a segment */
const SEGMENT_STRIDE = 12;
const INITIAL_CAPACITY = 64;
const LINE_WIDTH = 2;

/**
 * Line segments of a debug overlay, drawn in one draw call, each with its own color
 * @internal
 */
export class UIDebugLines {
  public readonly object: LineSegments2;
  public readonly material = new LineMaterial({
    linewidth: LINE_WIDTH,
    vertexColors: true,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  private readonly buffer = new UIDebugBuffer(SEGMENT_STRIDE, INITIAL_CAPACITY);
  private readonly geometry = new LineSegmentsGeometry();
  private boundArray: Float32Array | null = null;
  private interleaved: InstancedInterleavedBuffer | null = null;

  constructor(renderOrder: number) {
    this.object = new LineSegments2(this.geometry, this.material);
    this.object.renderOrder = renderOrder;
    this.object.frustumCulled = false;
    this.bindBuffer();
  }

  public begin(): void {
    this.buffer.begin();
  }

  /** Adds a segment with positions in layer coordinates and a linear color. Alpha is not drawn. */
  public add(
    startX: number,
    startY: number,
    startZ: number,
    endX: number,
    endY: number,
    endZ: number,
    color: DebugColor,
  ): void {
    const buffer = this.buffer;
    const index = buffer.add();
    buffer.write(index, startX);
    buffer.write(index + 1, startY);
    buffer.write(index + 2, startZ);
    buffer.write(index + 3, endX);
    buffer.write(index + 4, endY);
    buffer.write(index + 5, endZ);
    for (let offset = 6; offset < SEGMENT_STRIDE; offset += 3) {
      buffer.write(index + offset, color.x);
      buffer.write(index + offset + 1, color.y);
      buffer.write(index + offset + 2, color.z);
    }
  }

  /** Ends a frame, uploads the segments if they changed and returns whether they did */
  public end(): boolean {
    if (!this.buffer.end()) {
      return false;
    }
    this.bindBuffer();
    (this.interleaved as InstancedInterleavedBuffer).needsUpdate = true;
    this.geometry.instanceCount = this.buffer.instanceCount;
    this.object.visible = this.buffer.instanceCount > 0;
    return true;
  }

  public destroy(): void {
    this.geometry.dispose();
    this.material.dispose();
  }

  /** Points the attributes at the array of the buffer, a new one after it grew */
  private bindBuffer(): void {
    const array = this.buffer.array;
    if (array === this.boundArray) {
      return;
    }
    this.boundArray = array;
    const interleaved = new InstancedInterleavedBuffer(array, SEGMENT_STRIDE, 1);
    this.interleaved = interleaved;
    this.geometry.setAttribute("instanceStart", new InterleavedBufferAttribute(interleaved, 3, 0));
    this.geometry.setAttribute("instanceEnd", new InterleavedBufferAttribute(interleaved, 3, 3));
    this.geometry.setAttribute(
      "instanceColorStart",
      new InterleavedBufferAttribute(interleaved, 3, 6),
    );
    this.geometry.setAttribute(
      "instanceColorEnd",
      new InterleavedBufferAttribute(interleaved, 3, 9),
    );
  }
}

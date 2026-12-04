/** Linear color with alpha, as `UIColor.toGLSLColor` writes it */
export interface DebugColor {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

/**
 * Values of the instances of a debug batch, rewritten every frame in place. It tells whether a
 * frame wrote anything other than the frame before, so that the batch is uploaded, and the layer
 * drawn again, only then.
 * @internal
 */
export class UIDebugBuffer {
  /** Values of the instances, `stride` per instance */
  public array: Float32Array;
  private count = 0;
  private writtenCount = 0;
  private changed = true;

  /**
   * @param stride Values per instance
   * @param capacity Instances the buffer holds before it grows
   */
  constructor(
    public readonly stride: number,
    capacity: number,
  ) {
    this.array = new Float32Array(stride * capacity);
  }

  /** Instances written by the last frame */
  public get instanceCount(): number {
    return this.count;
  }

  /** Instances the array holds */
  public get capacity(): number {
    return this.array.length / this.stride;
  }

  public begin(): void {
    this.writtenCount = 0;
  }

  /** Adds an instance and returns the index of its first value for {@link write} */
  public add(): number {
    if (this.writtenCount === this.capacity) {
      const array = new Float32Array(this.array.length * 2);
      array.set(this.array);
      this.array = array;
      this.changed = true;
    }
    return this.writtenCount++ * this.stride;
  }

  /** Writes a value, compared at the 32-bit precision it is stored with */
  public write(index: number, value: number): void {
    const stored = Math.fround(value);
    if (this.array[index] !== stored) {
      this.array[index] = stored;
      this.changed = true;
    }
  }

  /** Ends a frame and returns whether it wrote anything other than the frame before */
  public end(): boolean {
    if (this.writtenCount !== this.count) {
      this.count = this.writtenCount;
      this.changed = true;
    }
    const changed = this.changed;
    this.changed = false;
    return changed;
  }
}

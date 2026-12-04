import type { UIProperty } from "../generic-plane/shared.js";

/**
 * Base class for progress bar fill functions.
 *
 * The GLSL source must define `float calculateMask()`, returning the fill (0..1) of the current
 * fragment. It can read `p_uv`, `p_progress`, `p_textureResolution` and every property returned
 * by {@link enumerateProperties} as `p_<name>`. Call {@link markChanged} when a property changes.
 */
export abstract class UIProgressMaskFunction {
  private versionInternal = 0;

  protected constructor(
    /** GLSL shader source code defining fill behavior */
    public readonly source: string,
  ) {}

  /** Grows with every change of a property, to compare with a value seen before */
  public get version(): number {
    return this.versionInternal;
  }

  /** Tells the progress bar to upload the properties again */
  protected markChanged(): void {
    this.versionInternal++;
  }

  /** Shader properties of the function, read in GLSL as `p_<name>` */
  public abstract enumerateProperties(): Record<string, UIProperty>;
}

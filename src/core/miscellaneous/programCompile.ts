import type { Camera, Material, Object3D, Scene, WebGLRenderer } from "three";

/**
 * `compile` of three r158 and later, which takes the target scene and returns the materials it
 * built programs for. Three r157 ignores the target scene and returns nothing.
 */
type CompileWithTargetScene = (
  object: Object3D,
  camera: Camera,
  targetScene: Scene | null,
) => Set<Material>;

/** The part of a three.js program the wait in {@link whenProgramsReady} reads */
interface ThreeProgram {
  /** Whether the build has ended. Always true without `KHR_parallel_shader_compile`. */
  isReady(): boolean;
  /** Reads the uniforms of the program, waiting for the link on the first call */
  getUniforms(): unknown;
}

/** Interval between checks of programs still building, as in three's `compileAsync` */
const POLL_INTERVAL_MS = 10;

/** Programs a wait has already linked, which no later wait waits for again */
const linkedPrograms = new WeakSet<ThreeProgram>();

/**
 * Builds the programs of every material under an object, hidden objects included. Three builds
 * them for the state of the renderer at the call, such as the current render target.
 * @param targetScene Scene the object is drawn in, whose lights and fog the programs are built
 *   for. The object itself if null. Three r157 ignores it.
 * @returns The materials to pass to {@link whenProgramsReady}. Empty on r157, which builds the
 *   programs during the call.
 */
export function compileObject(
  renderer: WebGLRenderer,
  object: Object3D,
  camera: Camera,
  targetScene: Scene | null = null,
): Material[] {
  if (!("compileAsync" in renderer)) {
    renderer.compile(object, camera);
    return [];
  }
  const compile = renderer.compile as unknown as CompileWithTargetScene;
  return [...compile.call(renderer, object, camera, targetScene)];
}

/**
 * Resolves once the programs of the materials can be drawn without waiting for the driver. With
 * `KHR_parallel_shader_compile` it asks whether each build has ended. Without it, it reads each
 * program in a timer callback of its own, so every wait for a link is a pause of its own and the
 * first frame drawing the programs does not wait. A material disposed meanwhile is not waited
 * for, and a lost context ends the wait.
 */
export function whenProgramsReady(
  renderer: WebGLRenderer,
  materials: readonly Material[],
): Promise<void> {
  const pending = new Set(materials);
  if (pending.size === 0) {
    return Promise.resolve();
  }
  const context = renderer.getContext();
  const parallelCompile = renderer.extensions.has("KHR_parallel_shader_compile");

  return new Promise((resolve) => {
    const check = (): void => {
      if (context.isContextLost()) {
        resolve();
        return;
      }
      let waited = false;
      for (const material of pending) {
        const program = programOf(renderer, material);
        if (program === undefined || linkedPrograms.has(program)) {
          pending.delete(material);
        } else if (parallelCompile) {
          if (program.isReady()) {
            pending.delete(material);
          }
        } else if (!waited) {
          program.getUniforms();
          linkedPrograms.add(program);
          pending.delete(material);
          waited = true;
        }
      }
      if (pending.size === 0) {
        resolve();
        return;
      }
      setTimeout(check, waited ? 0 : POLL_INTERVAL_MS);
    };
    setTimeout(check, 0);
  });
}

/** The program three draws the material with. Undefined once the material is disposed. */
function programOf(renderer: WebGLRenderer, material: Material): ThreeProgram | undefined {
  const properties = renderer.properties.get(material) as { currentProgram?: ThreeProgram };
  return properties.currentProgram;
}

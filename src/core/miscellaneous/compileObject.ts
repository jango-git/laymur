import type { Camera, Object3D, Scene, WebGLRenderer } from "three";

/** `compileAsync` of three r158 and later. The peer range admits r157, which lacks it. */
type CompileAsync = (
  object: Object3D,
  camera: Camera,
  targetScene?: Scene | null,
) => Promise<unknown>;

/**
 * Compiles the programs of every material under an object. Three builds them during the call,
 * from the state of the renderer at that moment, such as the current render target.
 * @param targetScene Scene the object is drawn in, whose lights and fog the programs are built
 *   for. The object itself if null. Three r157 ignores it.
 * @returns Resolves once the programs are ready. On r157 it resolves at once, after the
 *   synchronous build.
 */
export function compileObject(
  renderer: WebGLRenderer,
  object: Object3D,
  camera: Camera,
  targetScene: Scene | null = null,
): Promise<void> {
  const compileAsync = (renderer as { compileAsync?: CompileAsync }).compileAsync;
  if (compileAsync === undefined) {
    renderer.compile(object, camera);
    return Promise.resolve();
  }
  return compileAsync.call(renderer, object, camera, targetScene).then(() => undefined);
}

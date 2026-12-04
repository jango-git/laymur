import type { WebGLRenderer, WebGLRenderTarget } from "three";

/**
 * Runs an action with a render target bound, then binds the previous one again, with its cube
 * face and mipmap level, also if the action throws.
 * @param target Render target to bind, null for the canvas
 */
export function withRenderTarget<T>(
  renderer: WebGLRenderer,
  target: WebGLRenderTarget | null,
  action: () => T,
): T {
  const previousRenderTarget = renderer.getRenderTarget();
  const previousCubeFace = renderer.getActiveCubeFace();
  const previousMipmapLevel = renderer.getActiveMipmapLevel();
  renderer.setRenderTarget(target);
  try {
    return action();
  } finally {
    renderer.setRenderTarget(previousRenderTarget, previousCubeFace, previousMipmapLevel);
  }
}

import type { WebGLRenderer, WebGLRenderTarget } from "three";

/**
 * Runs an action with a render target bound, then binds the previous one again, also if the
 * action throws.
 * @param target Render target to bind, null for the canvas
 * @returns What the action returns
 */
export function withRenderTarget<T>(
  renderer: WebGLRenderer,
  target: WebGLRenderTarget | null,
  action: () => T,
): T {
  const previousRenderTarget = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  try {
    return action();
  } finally {
    renderer.setRenderTarget(previousRenderTarget);
  }
}

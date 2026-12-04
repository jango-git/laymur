import type { Material, Object3D } from "three";

import type { UILayer } from "../../src/core/index.js";
import type { UISceneWrapper } from "../../src/core/wrappers/UISceneWrapper/UISceneWrapper.js";

/** A shader as three.js hands it to onBeforeCompile */
export interface TestShader {
  vertexShader: string;
  fragmentShader: string;
  uniforms: Record<string, { value: unknown }>;
}

/** Runs onBeforeCompile of a material on a minimal shader and returns the shader */
export function compileShader(material: Material): TestShader {
  const shader: TestShader = {
    vertexShader: "void main() { gl_Position = vec4(position, 1.0); }",
    fragmentShader: "void main() { gl_FragColor = vec4(1.0); }",
    uniforms: {},
  };
  material.onBeforeCompile(shader as never, null as never);
  return shader;
}

/** Objects under the content of a layer, the content itself included */
export function contentObjects(layer: UILayer): Object3D[] {
  const objects: Object3D[] = [];
  layer.sceneWrapper.content.traverse((child) => objects.push(child));
  return objects;
}

/** Version of the content of a layer, which grows on every change that needs a redraw */
export function versionOf(layer: UILayer): number {
  return (layer.sceneWrapper as UISceneWrapper).version;
}

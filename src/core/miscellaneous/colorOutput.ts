import srgbTransferSource from "../shaders/UISRGBTransfer.js";
import { UIColorOutput } from "./UIColorOutput.js";

/**
 * Declarations the statements of {@link buildColorOutput} need, to place before main.
 * @param colorOutput Color the layer writes
 */
export function buildColorOutputDeclarations(colorOutput: UIColorOutput): string {
  return colorOutput === UIColorOutput.SRGB ? srgbTransferSource : "";
}

/**
 * Statements writing `diffuseColor`, linear and not premultiplied, into gl_FragColor. sRGB
 * output writes alpha 1 from opaque shaders, since such a target is shown as premultiplied
 * color.
 * @param colorOutput Color the layer writes
 * @param blend GLSL expression of the blend factor, which scales the alpha of premultiplied
 *   output (1 normal, 0 additive); null for an opaque shader, whose output is not premultiplied
 */
export function buildColorOutput(colorOutput: UIColorOutput, blend: string | null): string {
  if (colorOutput === UIColorOutput.SRGB) {
    return blend === null
      ? "gl_FragColor = vec4(laymurLinearToSRGB(diffuseColor.rgb), 1.0);"
      : `gl_FragColor = vec4(laymurLinearToSRGB(diffuseColor.rgb) * diffuseColor.a, diffuseColor.a * ${blend});`;
  }
  return blend === null
    ? "gl_FragColor = linearToOutputTexel(diffuseColor);"
    : `gl_FragColor = linearToOutputTexel(diffuseColor);
      gl_FragColor = vec4(gl_FragColor.rgb * gl_FragColor.a, gl_FragColor.a * ${blend});`;
}

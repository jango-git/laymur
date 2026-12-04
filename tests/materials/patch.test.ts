import { MeshBasicMaterial } from "three";
import { describe, expect, it } from "vitest";

import { UIMaskMaterialPatch } from "../../src/core/miscellaneous/mask/UIMaskMaterialPatch.js";
import { patchSRGBOutput } from "../../src/core/miscellaneous/material-patch/patchSRGBOutput.js";
import { compileShader } from "../helpers/layers.js";

function count(text: string, part: string): number {
  return text.split(part).length - 1;
}

describe("material patches", () => {
  it("stay applied once each when repeated in turn", () => {
    const material = new MeshBasicMaterial();
    const mask = new UIMaskMaterialPatch();
    for (let i = 0; i < 3; i++) {
      patchSRGBOutput(material, true);
      mask.apply(material);
    }
    const shader = compileShader(material);
    expect(count(shader.fragmentShader, "void laymurOutputOriginalMain()")).toBe(1);
    expect(count(shader.vertexShader, "void laymurMaskOriginalMain()")).toBe(1);
    expect(count(material.customProgramCacheKey(), "|laymur-srgb-output")).toBe(1);
    mask.destroy();
  });

  it("run after an onBeforeCompile that replaced the patched one", () => {
    const material = new MeshBasicMaterial();
    patchSRGBOutput(material, true);
    material.onBeforeCompile = (shader): void => {
      shader.fragmentShader = "/* replaced */\n" + shader.fragmentShader;
    };
    patchSRGBOutput(material, true);
    const shader = compileShader(material);
    expect(count(shader.fragmentShader, "/* replaced */")).toBe(1);
    expect(count(shader.fragmentShader, "void laymurOutputOriginalMain()")).toBe(1);
  });

  it("run once under an onBeforeCompile that wraps the patched one", () => {
    const material = new MeshBasicMaterial();
    patchSRGBOutput(material, true);
    const patched = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer): void => {
      patched.call(material, shader, renderer);
      shader.fragmentShader = "/* wrapped */\n" + shader.fragmentShader;
    };
    patchSRGBOutput(material, true);
    const shader = compileShader(material);
    expect(count(shader.fragmentShader, "/* wrapped */")).toBe(1);
    expect(count(shader.fragmentShader, "void laymurOutputOriginalMain()")).toBe(1);
  });

  it("switch sRGB output by a uniform, not by a new program", () => {
    const material = new MeshBasicMaterial();
    patchSRGBOutput(material, true);
    const key = material.customProgramCacheKey();
    const shader = compileShader(material);
    expect(shader.uniforms.laymurOutputSRGB.value).toBe(1);
    patchSRGBOutput(material, false);
    expect(shader.uniforms.laymurOutputSRGB.value).toBe(0);
    expect(material.customProgramCacheKey()).toBe(key);
  });
});

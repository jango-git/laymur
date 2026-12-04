import { Color } from "three";
import { describe, expect, it } from "vitest";

import { UIColor } from "../../src/core/index.js";
import { toCanvasColor } from "../../src/core/miscellaneous/color/canvasColor.js";

describe("UIColor", () => {
  it("is opaque white by default", () => {
    const color = new UIColor();
    expect([color.r, color.g, color.b, color.a]).toEqual([1, 1, 1, 1]);
  });

  it("reads hex numbers, hex strings and names", () => {
    expect(new UIColor(0xff8000).getHexStringRGB()).toBe("#ff8000");
    expect(new UIColor("#00ff0080").getHexStringRGBA()).toBe("#00ff0080");
    expect(new UIColor("#00ff0080").a).toBeCloseTo(128 / 255, 6);
    expect(new UIColor("navy", 0.5).getHexStringRGBA()).toBe("#00008080");
    expect(new UIColor("  Red ").getHexStringRGB()).toBe("#ff0000");
  });

  it("gives a hex RGBA number with a high red as unsigned", () => {
    expect(new UIColor(1, 0, 0, 1).getHexRGBA()).toBe(0xff0000ff);
  });

  it("clamps components to 0..1", () => {
    const color = new UIColor(2, -1, 0.5, 3);
    expect([color.r, color.g, color.b, color.a]).toEqual([1, 0, 0.5, 1]);
  });

  it("refuses unknown names and malformed hex strings", () => {
    expect(() => new UIColor("ultraviolet" as never)).toThrow(/unknown color name/);
    expect(() => new UIColor("#fff")).toThrow();
    expect(() => new UIColor("#gggggg")).toThrow();
    expect(() => new UIColor("#12zz56")).toThrow();
    expect(() => new UIColor(Number.NaN, 0, 0)).toThrow();
  });

  it("converts between HSL and RGB", () => {
    const color = new UIColor().setHSL(120, 1, 0.5);
    expect(color.getHexStringRGB()).toBe("#00ff00");
    const red = new UIColor("red");
    expect([red.hue, red.saturation, red.lightness]).toEqual([0, 1, 0.5]);
  });

  it("interpolates every component", () => {
    const color = new UIColor(0, 0, 0, 0).lerp(new UIColor(1, 0.5, 0, 1), 0.5);
    expect([color.r, color.g, color.b, color.a]).toEqual([0.5, 0.25, 0, 0.5]);
  });

  it("counts a version only when a component changes", () => {
    const color = new UIColor(0.2, 0.4, 0.6, 1);
    const version = color.version;
    color.setRGBA(0.2, 0.4, 0.6, 1);
    expect(color.version).toBe(version);
    color.setRGBA(0.2, 0.4, 0.7, 1);
    expect(color.version).toBeGreaterThan(version);
  });

  it("goes to linear and back through GLSL colors", () => {
    const color = new UIColor(0.5, 0.5, 0.5, 1);
    const linear = color.toGLSLColor();
    expect(linear.x).toBeCloseTo(0.214, 3);
    const back = new UIColor().setGLSLColor(linear.x, linear.y, linear.z, linear.w);
    expect(back.r).toBeCloseTo(0.5, 6);
  });

  it("keeps the color it is given as a three.js Color", () => {
    const threeColor = new Color(0x808080);
    expect(new UIColor(threeColor).getHexStringRGB()).toBe("#808080");
    expect(new UIColor("#808080").toThreeColor().getHexString()).toBe("808080");
  });

  it("writes CSS colors for a canvas", () => {
    expect(new UIColor(1, 0, 0, 0.5).toCSSColor()).toBe("rgba(255, 0, 0, 0.5)");
    expect(toCanvasColor("red")).toBe("rgba(255, 0, 0, 1)");
    expect(toCanvasColor("rebeccapurple")).toBe("rebeccapurple");
    expect(toCanvasColor(0x00ff00)).toBe("rgba(0, 255, 0, 1)");
  });
});

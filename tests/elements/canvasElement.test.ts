import { describe, expect, it } from "vitest";

import type { UICanvasElementOptions } from "../../src/core/index.js";
import { UIGraphics, UIText } from "../../src/core/index.js";
import { createLayer } from "../helpers/elements.js";

/** Whether the browser is asked to keep the canvas of the element in main memory */
function keepsInMemory(element: UIText | UIGraphics): boolean | undefined {
  const { canvas } = (
    element as unknown as {
      surface: { canvas: { settings?: CanvasRenderingContext2DSettings } };
    }
  ).surface;
  return canvas.settings?.willReadFrequently;
}

describe("UICanvasElement", () => {
  const cases: [string, Partial<UICanvasElementOptions>, boolean][] = [
    ["leaves the canvas to the GPU by default", {}, false],
    ["keeps the canvas in main memory with frequentRedraw", { frequentRedraw: true }, true],
  ];

  it.each(cases)("%s", (_, options, expected) => {
    const layer = createLayer();
    for (const element of [new UIText(layer, "12", options), new UIGraphics(layer, options)]) {
      expect(element.frequentRedraw).toBe(expected);
      expect(keepsInMemory(element)).toBe(expected);
    }
    layer.destroy();
  });
});

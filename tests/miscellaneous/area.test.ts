import { describe, expect, it } from "vitest";

import {
  UIAreaCircle,
  UIAreaPolygon,
  UIAreaRectangle,
  UIAreaRoundedRectangle,
  UIDummy,
  UIMode,
} from "../../src/core/index.js";
import { createLayer } from "../helpers/elements.js";

describe("interaction areas", () => {
  it("UIAreaRectangle holds its edges", () => {
    const area = new UIAreaRectangle(0.25, 0.25, 0.5, 0.5);
    expect(area.contains(0.25, 0.75)).toBe(true);
    expect(area.contains(0.5, 0.5)).toBe(true);
    expect(area.contains(0.2, 0.5)).toBe(false);
    expect(area.contains(0.5, 0.8)).toBe(false);
  });

  it("UIAreaCircle holds points within its radius", () => {
    const area = new UIAreaCircle(0.5, 0.5, 0.5);
    expect(area.contains(1, 0.5)).toBe(true);
    expect(area.contains(0.9, 0.9)).toBe(false);
  });

  it("UIAreaRoundedRectangle leaves out its corners", () => {
    const area = new UIAreaRoundedRectangle(0, 0, 1, 1, 0.25);
    expect(area.contains(0.5, 0.01)).toBe(true);
    expect(area.contains(0.01, 0.5)).toBe(true);
    expect(area.contains(0.02, 0.02)).toBe(false);
    expect(area.contains(0.1, 0.1)).toBe(true);
    expect(area.contains(0.98, 0.98)).toBe(false);
  });

  it("UIAreaRoundedRectangle rounds its corners by at most half the shorter side", () => {
    const area = new UIAreaRoundedRectangle(0, 0, 1, 0.4, 1);
    expect(area.contains(0.01, 0.01)).toBe(false);
    expect(area.contains(0.2, 0.01)).toBe(true);
    area.height = 1;
    expect(area.contains(0.1, 0.1)).toBe(false);
    expect(area.contains(0.5, 0.01)).toBe(true);
  });

  it("UIAreaPolygon holds points inside a concave outline", () => {
    const area = new UIAreaPolygon([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0.5, y: 0.4 },
      { x: 0, y: 1 },
    ]);
    expect(area.contains(0.5, 0.2)).toBe(true);
    expect(area.contains(0.9, 0.8)).toBe(true);
    expect(area.contains(0.5, 0.8)).toBe(false);
    expect(new UIAreaPolygon([{ x: 0, y: 0 }]).contains(0, 0)).toBe(false);
  });

  it("refuse points that are not numbers", () => {
    expect(() => new UIAreaCircle(0.5, 0.5, 0.5).contains(Number.NaN, 0)).toThrow();
  });
});

describe("UIDummy.interactionArea", () => {
  it("takes presses only inside the area, in units of the element size", () => {
    const layer = createLayer({ width: 200, height: 200, mode: UIMode.INTERACTIVE });
    const button = new UIDummy(layer, {
      x: 100,
      y: 100,
      width: 100,
      height: 50,
      mode: UIMode.INTERACTIVE,
    });
    button.interactionArea = new UIAreaCircle(0.5, 0.5, 0.5);
    const presses: number[] = [];
    button.signalPointerPressed.on(() => presses.push(1));
    layer.pressPointer(102, 102, 1);
    layer.releasePointer(102, 102, 1, false);
    expect(presses).toEqual([]);
    layer.pressPointer(150, 125, 1);
    layer.releasePointer(150, 125, 1, false);
    expect(presses).toEqual([1]);
    layer.destroy();
  });
});

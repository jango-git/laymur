import { Texture } from "three";
import { describe, expect, it } from "vitest";

import { UIImage, UIMicro, UIMode } from "../../src/core/index.js";
import { createLayer } from "../helpers/elements.js";

function createButton() {
  const layer = createLayer({ width: 400, height: 400, mode: UIMode.INTERACTIVE });
  const button = new UIImage(layer, new Texture(), {
    x: 100,
    y: 100,
    width: 100,
    height: 100,
    mode: UIMode.INTERACTIVE,
  });
  const presses: number[] = [];
  button.signalPointerPressed.on(() => presses.push(1));
  const press = (x: number, y: number): void => {
    layer.pressPointer(x, y, 1);
    layer.releasePointer(x, y, 1, false);
  };
  return { layer, button, presses, press };
}

describe("UIMicro", () => {
  it("leaves the layout of the element as it is", () => {
    const { layer, button } = createButton();
    button.micro.x = 50;
    button.micro.setUnifiedScale(2);
    button.micro.angle = 45;
    layer.update(0);
    expect([button.x, button.y, button.width, button.height]).toEqual([100, 100, 100, 100]);
    layer.destroy();
  });

  it("moves the input with the element by default", () => {
    const { layer, button, presses, press } = createButton();
    button.micro.x = 200;
    press(150, 150);
    expect(presses).toEqual([]);
    press(350, 150);
    expect(presses).toEqual([1]);
    layer.destroy();
  });

  it("scales the input around its anchor", () => {
    const { layer, button, presses, press } = createButton();
    button.micro.setUnifiedScale(2);
    press(60, 60);
    expect(presses).toEqual([1]);
    button.micro.setUnifiedAnchor(0);
    press(60, 60);
    expect(presses).toEqual([1]);
    press(280, 280);
    expect(presses).toEqual([1, 1]);
    layer.destroy();
  });

  it("rotates the input with the element", () => {
    const { layer, button, presses, press } = createButton();
    button.micro.angle = 45;
    press(103, 103);
    expect(presses).toEqual([]);
    press(150, 195);
    expect(presses).toEqual([1]);
    layer.destroy();
  });

  it("keeps the input on the layout rectangle when affectsInput is off", () => {
    const { layer, button, presses, press } = createButton();
    button.micro.affectsInput = false;
    button.micro.x = 200;
    press(150, 150);
    expect(presses).toEqual([1]);
    layer.destroy();
  });

  it("takes no input when scaled to nothing", () => {
    const { layer, button, presses, press } = createButton();
    button.micro.scaleX = 0;
    press(150, 150);
    expect(presses).toEqual([]);
    layer.destroy();
  });

  it("converts between degrees and radians", () => {
    const micro = new UIMicro({ rotation: Math.PI / 2 });
    expect(micro.angle).toBeCloseTo(90, 9);
    micro.angle = 180;
    expect(micro.rotation).toBeCloseTo(Math.PI, 9);
  });

  it("resets and copies transforms but keeps affectsInput", () => {
    const micro = new UIMicro({ x: 5, scaleY: 3, affectsInput: false });
    const copy = new UIMicro({ affectsInput: true });
    copy.copy(micro);
    expect([copy.x, copy.scaleY, copy.affectsInput]).toEqual([5, 3, true]);
    micro.reset();
    expect([micro.x, micro.scaleY, micro.affectsInput]).toEqual([0, 1, false]);
  });

  it("refuses values that are not numbers", () => {
    const micro = new UIMicro();
    expect(() => (micro.x = Number.NaN)).toThrow();
    expect(() => new UIMicro({ scaleX: Number.POSITIVE_INFINITY })).toThrow();
  });
});

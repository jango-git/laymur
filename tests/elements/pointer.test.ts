import { describe, expect, it } from "vitest";

import { UIDummy, UIMode } from "../../src/core/index.js";
import { createLayer } from "../helpers/elements.js";

function setup() {
  const layer = createLayer({ width: 300, height: 300, mode: UIMode.INTERACTIVE });
  const button = new UIDummy(layer, {
    x: 100,
    y: 100,
    width: 100,
    height: 100,
    mode: UIMode.INTERACTIVE,
  });
  const events: string[] = [];
  button.signalPointerPressed.on(() => events.push("press"));
  button.signalPointerReleased.on(() => events.push("release"));
  button.signalPointerEntered.on(() => events.push("enter"));
  button.signalPointerLeft.on(() => events.push("leave"));
  button.signalPointerClicked.on(() => events.push("click"));
  button.signalPointerDragged.on(() => events.push("drag"));
  button.signalPointerCancelled.on(() => events.push("cancel"));
  return { layer, button, events };
}

describe("element pointer signals", () => {
  it("report a hovering mouse entering and leaving", () => {
    const { layer, events } = setup();
    layer.movePointer(50, 50, 1, false);
    layer.movePointer(150, 150, 1, false);
    layer.movePointer(160, 150, 1, false);
    layer.movePointer(250, 150, 1, false);
    expect(events.filter((event) => event === "enter" || event === "leave")).toEqual([
      "enter",
      "leave",
    ]);
    layer.destroy();
  });

  it("end a press released over the element with a click", () => {
    const { layer, events } = setup();
    layer.pressPointer(150, 150, 1);
    layer.releasePointer(150, 150, 1, true);
    expect(events).toContain("click");
    expect(events).not.toContain("cancel");
    expect(events.indexOf("press")).toBeLessThan(events.indexOf("click"));
    layer.destroy();
  });

  it("end a press released outside the element with a cancel", () => {
    const { layer, events } = setup();
    layer.pressPointer(150, 150, 1);
    layer.movePointer(250, 250, 1, true);
    layer.releasePointer(250, 250, 1, false);
    expect(events).toContain("cancel");
    expect(events).not.toContain("click");
    layer.destroy();
  });

  it("report drags of the pressed pointer, over the element or not", () => {
    const { layer, events } = setup();
    layer.pressPointer(150, 150, 1);
    layer.movePointer(160, 150, 1, true);
    layer.movePointer(280, 150, 1, true);
    expect(events.filter((event) => event === "drag")).toHaveLength(2);
    layer.destroy();
  });

  it("keep a released mouse over the element and let a released touch leave", () => {
    const mouse = setup();
    mouse.layer.pressPointer(150, 150, 1);
    mouse.layer.releasePointer(150, 150, 1, true);
    expect(mouse.events).not.toContain("leave");
    mouse.layer.destroy();
    const touch = setup();
    touch.layer.pressPointer(150, 150, 1);
    touch.layer.releasePointer(150, 150, 1, false);
    expect(touch.events[touch.events.length - 1]).toBe("leave");
    touch.layer.destroy();
  });

  it("cancel a held press when the element stops taking input", () => {
    const { layer, button, events } = setup();
    layer.pressPointer(150, 150, 1);
    button.mode = UIMode.VISIBLE;
    layer.releasePointer(150, 150, 1, false);
    expect(events).toContain("cancel");
    expect(events).not.toContain("click");
    layer.destroy();
  });

  it("follow each pointer on its own", () => {
    const { layer, events } = setup();
    layer.pressPointer(150, 150, 1);
    layer.pressPointer(120, 120, 2);
    layer.releasePointer(150, 150, 1, false);
    layer.movePointer(280, 280, 2, true);
    layer.releasePointer(280, 280, 2, false);
    expect(events.filter((event) => event === "click")).toHaveLength(1);
    expect(events.filter((event) => event === "cancel")).toHaveLength(1);
    layer.destroy();
  });

  it("give nothing to an element that is only visible or hidden", () => {
    const { layer, button, events } = setup();
    for (const mode of [UIMode.VISIBLE, UIMode.HIDDEN]) {
      button.mode = mode;
      layer.pressPointer(150, 150, 1);
      layer.releasePointer(150, 150, 1, false);
    }
    expect(events).toEqual([]);
    layer.destroy();
  });

  it("give nothing while the layer takes no input", () => {
    const { layer, events } = setup();
    layer.mode = UIMode.VISIBLE;
    layer.pressPointer(150, 150, 1);
    layer.releasePointer(150, 150, 1, false);
    expect(events).toEqual([]);
    layer.destroy();
  });

  it("carry the position and the pointer in the event", () => {
    const { layer, button } = setup();
    const received: unknown[] = [];
    button.signalPointerPressed.on((event) =>
      received.push([event.x, event.y, event.identifier, event.element]),
    );
    layer.pressPointer(130, 170, 4);
    expect(received).toEqual([[130, 170, 4, button]]);
    layer.destroy();
  });
});

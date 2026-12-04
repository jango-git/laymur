import { Matrix4 } from "three";
import { describe, expect, it } from "vitest";

import { UIDummy, UIMode, UITextureLayer } from "../../src/core/index.js";
import { UIExplodedViewDebug } from "../../src/debug/index.js";

function setup() {
  const layer = new UITextureLayer({ width: 200, height: 200, mode: UIMode.INTERACTIVE });
  const bottom = new UIDummy(layer, {
    x: 0,
    y: 0,
    width: 200,
    height: 200,
    mode: UIMode.INTERACTIVE,
  });
  const top = new UIDummy(layer, { x: 50, y: 50, width: 50, height: 50, mode: UIMode.INTERACTIVE });
  const events: string[] = [];
  for (const [name, element] of [
    ["bottom", bottom],
    ["top", top],
  ] as const) {
    element.signalPointerClicked.on(() => events.push(`${name}:click`));
    element.signalPointerCancelled.on(() => events.push(`${name}:cancel`));
  }
  return { layer, bottom, top, events };
}

describe("layer input", () => {
  it("gives the press and the click to the top element", () => {
    const { layer, events } = setup();
    layer.pressPointer(60, 60, 1);
    layer.releasePointer(60, 60, 1, false);
    expect(events).toEqual(["top:click"]);
    layer.destroy();
  });

  it("lets a press through a transparent element to the element below", () => {
    const { layer, top, events } = setup();
    top.mode = UIMode.INTERACTIVE_TRANSPARENT;
    layer.pressPointer(60, 60, 1);
    layer.releasePointer(60, 60, 1, false);
    expect(events).toEqual(["bottom:click"]);
    layer.destroy();
  });

  it("cancels a held press on cancelPointers and drops its release", () => {
    const { layer, events } = setup();
    layer.pressPointer(10, 10, 1);
    layer.cancelPointers();
    layer.releasePointer(10, 10, 1, false);
    expect(events).toEqual(["bottom:cancel"]);
    layer.destroy();
  });

  it("stops while the exploded view is on", () => {
    const { layer, events } = setup();
    new UIExplodedViewDebug(layer);
    layer.update(0);
    layer.pressPointer(60, 60, 1);
    layer.releasePointer(60, 60, 1, false);
    expect(events).toEqual([]);
    layer.destroy();
  });

  it("reports a cancelled pointer at its last known position", () => {
    const { layer } = setup();
    const cancels: unknown[] = [];
    layer.signalPointerCancelled.on((event) => cancels.push([event.x, event.y, event.layer]));
    layer.pressPointer(10, 20, 1);
    layer.movePointer(30, 40, 1, true);
    layer.cancelPointer(1);
    layer.cancelPointer(1);
    layer.movePointer(70, 80, 2, false);
    layer.cancelPointers();
    expect(cancels).toEqual([
      [30, 40, layer],
      [70, 80, layer],
    ]);
    layer.destroy();
  });

  it("drops the moves and the release of a cancelled press", () => {
    const { layer } = setup();
    const reported: string[] = [];
    layer.signalPointerMoved.on(() => reported.push("move"));
    layer.signalPointerReleased.on(() => reported.push("release"));
    layer.pressPointer(60, 60, 1);
    layer.cancelPointer(1);
    layer.movePointer(70, 70, 1, true);
    layer.releasePointer(70, 70, 1, false);
    layer.movePointer(70, 70, 1, false);
    expect(reported).toEqual(["move"]);
    layer.destroy();
  });

  it("does not report a pointer it does not know as cancelled", () => {
    const { layer, events } = setup();
    const cancels: number[] = [];
    layer.signalPointerCancelled.on(() => cancels.push(1));
    layer.cancelPointer(7);
    expect(cancels).toEqual([]);
    expect(events).toEqual([]);
    layer.destroy();
  });

  it("reports held pointers cancelled when the layer is destroyed", () => {
    const { layer, events } = setup();
    const cancels: unknown[] = [];
    layer.signalPointerCancelled.on((event) => cancels.push([event.x, event.y]));
    layer.pressPointer(60, 60, 1);
    layer.destroy();
    expect(cancels).toEqual([[60, 60]]);
    expect(events).toEqual(["top:cancel"]);
  });
});

describe("UIExplodedViewDebug", () => {
  it("leaves the content of the layer as it is", () => {
    const { layer } = setup();
    const view = new UIExplodedViewDebug(layer, { spacing: 8 });
    layer.update(0);
    expect(layer.sceneWrapper.content.matrix.equals(new Matrix4())).toBe(true);
    view.destroy();
    layer.destroy();
  });
});

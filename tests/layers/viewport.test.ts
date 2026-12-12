import { afterEach, describe, expect, it } from "vitest";

import {
  UIDummy,
  UIElementViewport,
  UIMode,
  UIOrientation,
  UIResizePolicyFixedHeight,
  UIViewportLayer,
} from "../../src/core/index.js";

interface WindowStub {
  innerWidth: number;
  innerHeight: number;
}

const windowStub = window as unknown as WindowStub;

function resizeWindow(width: number, height: number): void {
  windowStub.innerWidth = width;
  windowStub.innerHeight = height;
  window.dispatchEvent(new Event("resize"));
}

function pointer(type: string, clientX: number, clientY: number, buttons: number): Event {
  return Object.assign(new Event(type), {
    clientX,
    clientY,
    buttons,
    pointerId: 1,
    pointerType: "mouse",
  });
}

afterEach(() => {
  resizeWindow(800, 600);
});

describe("UIViewportLayer", () => {
  it("takes its size from the window through the resize policy", () => {
    const layer = new UIViewportLayer({ resizePolicy: new UIResizePolicyFixedHeight(1200, 2400) });
    expect(layer.width).toBe(1600);
    expect(layer.height).toBe(1200);
    expect(layer.orientation).toBe(UIOrientation.HORIZONTAL);
    layer.destroy();
  });

  it("follows the window size and orientation", () => {
    const layer = new UIViewportLayer({ resizePolicy: new UIResizePolicyFixedHeight(1200, 2400) });
    const sizes: [number, number][] = [];
    layer.signalResized.on((width, height) => sizes.push([width, height]));
    resizeWindow(300, 600);
    expect(layer.orientation).toBe(UIOrientation.VERTICAL);
    expect(sizes).toEqual([[1200, 2400]]);
    layer.destroy();
    resizeWindow(800, 800);
    expect(sizes).toHaveLength(1);
  });

  it("maps window pointers to layer units, with y up", () => {
    const layer = new UIViewportLayer({
      resizePolicy: new UIResizePolicyFixedHeight(1200, 1200),
      mode: UIMode.INTERACTIVE,
    });
    const presses: [number, number][] = [];
    layer.signalPointerPressed.on((event) => presses.push([event.x, event.y]));
    window.dispatchEvent(pointer("pointerdown", 200, 150, 1));
    window.dispatchEvent(pointer("pointerup", 200, 150, 0));
    expect(presses).toEqual([[400, 900]]);
    layer.destroy();
  });

  it("gives presses to its elements", () => {
    const layer = new UIViewportLayer({ mode: UIMode.INTERACTIVE });
    const button = new UIDummy(layer, {
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      mode: UIMode.INTERACTIVE,
    });
    const clicks: number[] = [];
    button.signalPointerClicked.on(() => clicks.push(1));
    window.dispatchEvent(pointer("pointerdown", 50, 550, 1));
    window.dispatchEvent(pointer("pointerup", 50, 550, 0));
    window.dispatchEvent(pointer("pointerdown", 500, 100, 1));
    window.dispatchEvent(pointer("pointerup", 500, 100, 0));
    expect(clicks).toEqual([1]);
    layer.destroy();
  });

  it("cancels held pointers when the window loses focus", () => {
    const layer = new UIViewportLayer({ mode: UIMode.INTERACTIVE });
    const cancels: number[] = [];
    layer.signalPointerCancelled.on(() => cancels.push(1));
    window.dispatchEvent(pointer("pointerdown", 50, 50, 1));
    window.dispatchEvent(new Event("blur"));
    expect(cancels).toEqual([1]);
    layer.destroy();
  });

  it("takes only the pointers passed by hand with page input off", () => {
    const layer = new UIViewportLayer({ mode: UIMode.INTERACTIVE, pageInput: false });
    const presses: number[] = [];
    layer.signalPointerPressed.on((event) => presses.push(event.identifier));
    window.dispatchEvent(pointer("pointerdown", 50, 50, 1));
    layer.pressPointer(10, 10, -1);
    expect(presses).toEqual([-1]);
    layer.pageInput = true;
    window.dispatchEvent(pointer("pointerdown", 50, 50, 1));
    expect(presses).toEqual([-1, 1]);
    layer.destroy();
  });

  it("cancels its pointers when page input turns off and ignores the page after", () => {
    const layer = new UIViewportLayer({ mode: UIMode.INTERACTIVE });
    const button = new UIDummy(layer, {
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      mode: UIMode.INTERACTIVE,
    });
    const events: string[] = [];
    button.signalPointerCancelled.on(({ identifier }) => events.push(`cancel ${identifier}`));
    button.signalPointerClicked.on(({ identifier }) => events.push(`click ${identifier}`));
    window.dispatchEvent(pointer("pointerdown", 50, 550, 1));
    layer.pageInput = false;
    window.dispatchEvent(pointer("pointerup", 50, 550, 0));
    layer.pressPointer(50, 50, -1);
    layer.releasePointer(50, 50, -1, true);
    expect(events).toEqual(["cancel 1", "click -1"]);
    layer.destroy();
  });

  it("ignores presses outside an element viewport", () => {
    let rect = { left: 100, top: 100, right: 300, bottom: 200, width: 200, height: 100 };
    const element = { getBoundingClientRect: () => rect } as unknown as Element;
    const globals = globalThis as unknown as Record<string, unknown>;
    const previousObserver = globals.ResizeObserver;
    globals.ResizeObserver = class {
      public observe(): void {}
      public disconnect(): void {}
    };
    const viewport = new UIElementViewport(element);
    const layer = new UIViewportLayer({ viewport, mode: UIMode.INTERACTIVE });
    expect([layer.width, layer.height]).toEqual([200, 100]);
    const presses: [number, number][] = [];
    layer.signalPointerPressed.on((event) => presses.push([event.x, event.y]));
    window.dispatchEvent(pointer("pointerdown", 50, 50, 1));
    window.dispatchEvent(pointer("pointerdown", 150, 180, 1));
    expect(presses).toEqual([[50, 20]]);
    rect = { left: 0, top: 0, right: 400, bottom: 100, width: 400, height: 100 };
    viewport.toLocal(0, 0, { x: 0, y: 0 });
    expect(layer.width).toBe(400);
    layer.destroy();
    expect(viewport.destroyed).toBe(false);
    viewport.destroy();
    globals.ResizeObserver = previousObserver;
  });
});

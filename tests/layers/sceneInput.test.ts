import type { Object3D } from "three";
import { OrthographicCamera, Scene } from "three";
import { describe, expect, it } from "vitest";

import type { UILayer } from "../../src/core/index.js";
import {
  UIDummy,
  UILayerPlane,
  UIMode,
  UIScenePointerInput,
  UITextureLayer,
  UIWorldLayer,
} from "../../src/core/index.js";

const element = {
  getBoundingClientRect: () => ({
    left: 0,
    top: 0,
    right: 200,
    bottom: 200,
    width: 200,
    height: 200,
  }),
} as HTMLElement;

function inScene(object: Object3D): void {
  new Scene().add(object);
  object.updateMatrixWorld(true);
}

function createCamera(): OrthographicCamera {
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.set(0, 0, 5);
  camera.updateMatrixWorld(true);
  return camera;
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

function click(clientX: number, clientY: number): void {
  window.dispatchEvent(pointer("pointerdown", clientX, clientY, 1));
  window.dispatchEvent(pointer("pointerup", clientX, clientY, 0));
}

function watch(layer: UILayer): string[] {
  const events: string[] = [];
  const target = new UIDummy(layer, {
    x: 0,
    y: 0,
    width: 50,
    height: 50,
    mode: UIMode.INTERACTIVE,
  });
  target.signalPointerClicked.on(() => events.push("click"));
  return events;
}

function createWorldLayer(): UIWorldLayer {
  return new UIWorldLayer({ width: 100, height: 100, worldWidth: 2, mode: UIMode.INTERACTIVE });
}

describe("UIScenePointerInput", () => {
  it("passes page clicks to a world layer at the point under the pointer", () => {
    const layer = createWorldLayer();
    inScene(layer.object);
    const events = watch(layer);
    const input = new UIScenePointerInput(layer, createCamera(), element);
    click(150, 50);
    expect(events).toEqual([]);
    click(25, 175);
    expect(events).toEqual(["click"]);
    input.destroy();
    click(25, 175);
    expect(events).toEqual(["click"]);
    layer.destroy();
  });

  it("passes page clicks to a texture layer through its plane", () => {
    const layer = new UITextureLayer({ width: 100, height: 100, mode: UIMode.INTERACTIVE });
    const plane = new UILayerPlane(layer, { width: 2 });
    inScene(plane);
    const events = watch(layer);
    const input = new UIScenePointerInput(plane, createCamera(), element);
    expect(input.layer).toBe(layer);
    click(25, 175);
    expect(events).toEqual(["click"]);
    input.destroy();
    plane.destroy();
    layer.destroy();
  });

  it("stops once the layer is destroyed", () => {
    const layer = createWorldLayer();
    const input = new UIScenePointerInput(layer, createCamera(), element);
    layer.destroy();
    expect(input.destroyed).toBe(true);
    input.destroy();
  });

  it("ignores presses outside the element and follows a drag out of it", () => {
    const layer = createWorldLayer();
    inScene(layer.object);
    const presses: number[] = [];
    const moves: number[] = [];
    layer.signalPointerPressed.on((event) => presses.push(event.x));
    layer.signalPointerMoved.on((event) => moves.push(event.x));
    const input = new UIScenePointerInput(layer, createCamera(), element);
    window.dispatchEvent(pointer("pointerdown", 250, 100, 1));
    expect(presses).toEqual([]);
    window.dispatchEvent(pointer("pointerdown", 100, 100, 1));
    window.dispatchEvent(pointer("pointermove", 250, 100, 1));
    expect(presses).toEqual([50]);
    expect(moves).toEqual([125]);
    window.dispatchEvent(pointer("pointerup", 250, 100, 0));
    window.dispatchEvent(pointer("pointermove", 250, 100, 0));
    expect(moves).toEqual([125]);
    input.destroy();
    layer.destroy();
  });

  it("stops once the plane is destroyed", () => {
    const layer = new UITextureLayer({ width: 100, height: 100, mode: UIMode.INTERACTIVE });
    const plane = new UILayerPlane(layer, { width: 2 });
    const input = new UIScenePointerInput(plane, createCamera(), element);
    plane.destroy();
    expect(plane.destroyed).toBe(true);
    expect(input.destroyed).toBe(true);
    layer.destroy();
  });

  it("gives no presses to a layer outside a scene or hidden", () => {
    const layer = createWorldLayer();
    layer.object.updateMatrixWorld(true);
    const events = watch(layer);
    const input = new UIScenePointerInput(layer, createCamera(), element);
    click(25, 175);
    expect(events).toEqual([]);
    inScene(layer.object);
    layer.object.visible = false;
    click(25, 175);
    expect(events).toEqual([]);
    layer.object.visible = true;
    click(25, 175);
    expect(events).toEqual(["click"]);
    input.destroy();
    layer.destroy();
  });

  it("cancels a press when the plane is destroyed during it", () => {
    const layer = new UITextureLayer({ width: 100, height: 100, mode: UIMode.INTERACTIVE });
    const plane = new UILayerPlane(layer, { width: 2 });
    inScene(plane);
    const cancels: number[] = [];
    layer.signalPointerCancelled.on(() => cancels.push(1));
    new UIScenePointerInput(plane, createCamera(), element);
    window.dispatchEvent(pointer("pointerdown", 25, 175, 1));
    plane.destroy();
    window.dispatchEvent(pointer("pointerup", 25, 175, 0));
    expect(cancels).toEqual([1]);
    layer.destroy();
  });
});

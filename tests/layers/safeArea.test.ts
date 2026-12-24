import type { WebGLRenderer } from "three";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  UIDummy,
  UIElementViewport,
  UIHorizontalDistanceConstraint,
  UIOrientation,
  UIResizePolicyCrossInverted,
  UIVerticalDistanceConstraint,
  UIViewportLayer,
  UIWindowViewport,
} from "../../src/core/index.js";
import { ElementStub, PageStub, resizeWindow } from "../helpers/page.js";

let page: PageStub;

/** Prepares a frame the way `render` does, without drawing it */
class TestLayer extends UIViewportLayer {
  public prepareFrame(): void {
    this.prepareOutput({ getPixelRatio: () => 1 } as WebGLRenderer);
  }
}

function box(area: { x: number; y: number; width: number; height: number }): number[] {
  return [area.x, area.y, area.width, area.height];
}

function watch(element: ElementStub): UIElementViewport {
  return new UIElementViewport(element as unknown as Element);
}

beforeEach(() => {
  page = new PageStub();
  resizeWindow(400, 800);
});

afterEach(() => {
  resizeWindow(800, 600);
  page.restore();
});

describe("UIViewportLayer.safeArea", () => {
  it("is the whole layer by default, whatever the cutouts", () => {
    page.setCutouts({ top: 50 });
    const layer = new UIViewportLayer();
    expect(box(layer.safeArea)).toEqual([0, 0, 400, 800]);
    expect(page.elements.size).toBe(0);
    layer.destroy();
  });

  it("leaves out the cutouts and follows them", () => {
    page.setCutouts({ top: 50, bottom: 30 });
    const layer = new UIViewportLayer({ avoidCutouts: true });
    expect(box(layer.safeArea)).toEqual([0, 30, 400, 720]);
    let resizes = 0;
    layer.signalResized.on(() => resizes++);
    page.setCutouts({ top: 20 });
    page.reportSizes();
    expect(box(layer.safeArea)).toEqual([0, 0, 400, 780]);
    expect([layer.width, layer.height]).toEqual([400, 800]);
    page.reportSizes();
    expect(resizes).toBe(1);
    layer.destroy();
  });

  it("takes the larger of the minimum and the cutout on each side", () => {
    page.setCutouts({ top: 50, bottom: 30 });
    const layer = new UIViewportLayer({
      avoidCutouts: true,
      minimumInsets: { left: 10, right: 0, top: 60, bottom: 20 },
    });
    expect(box(layer.safeArea)).toEqual([10, 30, 390, 710]);
    layer.destroy();
  });

  it("is what the resize policy scales by", () => {
    const layer = new UIViewportLayer({
      resizePolicy: new UIResizePolicyCrossInverted(1000, 1000),
      minimumInsets: [100, 0],
    });
    expect(box(layer.safeArea)).toEqual([500, 0, 1000, 4000]);
    expect(layer.width).toBe(2000);
    layer.destroy();
  });

  it("is what the orientation goes by", () => {
    const layer = new UIViewportLayer({ minimumInsets: [0, 250] });
    expect(layer.orientation).toBe(UIOrientation.HORIZONTAL);
    layer.destroy();
  });

  it("follows a changed minimum and switched cutouts on the next frame", () => {
    page.setCutouts({ top: 50 });
    const layer = new TestLayer();
    layer.minimumInsets.bottom = 20;
    layer.prepareFrame();
    expect(box(layer.safeArea)).toEqual([0, 20, 400, 780]);
    layer.avoidCutouts = true;
    layer.prepareFrame();
    expect(box(layer.safeArea)).toEqual([0, 20, 400, 730]);
    layer.avoidCutouts = false;
    layer.prepareFrame();
    expect(box(layer.safeArea)).toEqual([0, 20, 400, 780]);
    page.setCutouts({ top: 70 });
    page.reportSizes();
    expect(box(layer.safeArea)).toEqual([0, 20, 400, 780]);
    layer.destroy();
  });

  it("ignores insets that leave nothing of an axis", () => {
    const layer = new UIViewportLayer({ minimumInsets: [10, 400] });
    expect(box(layer.safeArea)).toEqual([10, 0, 380, 800]);
    layer.destroy();
  });

  it("takes the size once a viewport without one is laid out", () => {
    page.setCutouts({ top: 50 });
    const element = new ElementStub(0, 0, 0, 0);
    const viewport = watch(element);
    const layer = new UIViewportLayer({ viewport, avoidCutouts: true });
    Object.assign(element, { width: 400, height: 800 });
    page.reportSizes();
    expect(box(layer.safeArea)).toEqual([0, 0, 400, 750]);
    layer.destroy();
    viewport.destroy();
  });

  it("stops observing the page with the last layer that avoids cutouts", () => {
    const first = new UIViewportLayer({ avoidCutouts: true });
    const second = new UIViewportLayer({ avoidCutouts: true });
    expect(page.elements.size).toBe(2);
    first.destroy();
    expect(page.elements.size).toBe(2);
    second.destroy();
    expect(page.elements.size).toBe(0);
    expect(page.observed).toBe(false);
    expect(second.safeArea.destroyed).toBe(true);
  });
});

describe("UIViewportLayer.safeArea when the device turns", () => {
  it.each(["window", "element"])("lays out once, before the handlers, on the %s", (kind) => {
    page.setCutouts({ top: 50 });
    const canvas = new ElementStub(0, 0, 400, 800);
    const viewport = kind === "window" ? new UIWindowViewport() : watch(canvas);
    const layer = new UIViewportLayer({ viewport, avoidCutouts: true });
    const button = new UIDummy(layer, { width: 40, height: 40 });
    new UIHorizontalDistanceConstraint(layer.safeArea, button, { anchorA: 0, anchorB: 0 });
    new UIVerticalDistanceConstraint(layer.safeArea, button, { anchorA: 1, anchorB: 1 });
    expect([button.x, button.oppositeY]).toEqual([0, 750]);
    const seen: number[][] = [];
    layer.signalResized.on(() => seen.push([button.x, button.oppositeY]));
    page.setCutouts({ left: 50 });
    Object.assign(canvas, { width: 800, height: 400 });
    resizeWindow(800, 400);
    page.reportSizes();
    expect(seen).toEqual([[50, 400]]);
    layer.destroy();
    viewport.destroy();
  });
});

describe("UIViewport.insets", () => {
  it("are the parts of the cutouts over an element", () => {
    page.setCutouts({ right: 30, top: 50, bottom: 40 });
    const viewport = watch(new ElementStub(100, 20, 300, 680));
    expect(viewport.insets).toEqual({ left: 0, right: 30, top: 30, bottom: 0 });
    viewport.destroy();
  });

  it("are none on a device without cutouts for an element reaching out of the window", () => {
    const viewport = watch(new ElementStub(-50, -100, 500, 1000));
    expect(viewport.insets).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
    viewport.destroy();
  });

  it("follow an element that moves without resizing on the next frame of a layer", () => {
    page.setCutouts({ top: 50 });
    const canvas = new ElementStub(0, 800, 400, 800);
    const viewport = watch(canvas);
    const layer = new TestLayer({ viewport, avoidCutouts: true });
    expect(layer.safeArea.height).toBe(800);
    canvas.top = 0;
    layer.prepareFrame();
    expect(layer.safeArea.height).toBe(750);
    layer.destroy();
    viewport.destroy();
  });

  it.each(["window", "element"])("report a change to one who only listens, on the %s", (kind) => {
    const viewport =
      kind === "window" ? new UIWindowViewport() : watch(new ElementStub(0, 0, 400, 800));
    const seen: number[] = [];
    viewport.signalInsetsChanged.on(() => seen.push(viewport.insets.top));
    page.setCutouts({ top: 50 });
    page.reportSizes();
    expect(seen).toEqual([50]);
    viewport.destroy();
  });

  it("report a change that comes together with a resize", () => {
    const viewport = new UIWindowViewport();
    const events: string[] = [];
    viewport.signalInsetsChanged.on(() => events.push("insets"));
    viewport.signalResized.on(() => events.push(`resized ${viewport.insets.left}`));
    page.setCutouts({ left: 50 });
    resizeWindow(800, 400);
    expect(events).toEqual(["resized 50", "insets"]);
    viewport.destroy();
  });

  it("reach every viewport when one of them has measured the change first", () => {
    const window = new UIWindowViewport();
    const element = watch(new ElementStub(0, 0, 400, 300));
    expect([window.insets.top, element.insets.top]).toEqual([0, 0]);
    page.setCutouts({ top: 50 });
    resizeWindow(400, 700);
    page.reportSizes();
    expect([window.insets.top, element.insets.top]).toEqual([50, 50]);
    window.destroy();
    element.destroy();
  });

  it("are a snapshot, replaced by a change", () => {
    const viewport = new UIWindowViewport();
    const before = viewport.insets;
    page.setCutouts({ top: 50 });
    page.reportSizes();
    expect([before.top, viewport.insets.top]).toEqual([0, 50]);
    viewport.destroy();
  });
});

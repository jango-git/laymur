import { describe, expect, it } from "vitest";

import type { UITextOptions } from "../../src/core/index.js";
import {
  UIAspectConstraint,
  UIText,
  UITextLineBox,
  UITextResizeMode,
  UIWidthConstraint,
} from "../../src/core/index.js";
import { createLayer } from "../helpers/elements.js";
import { CHARACTER_WIDTH } from "../setup.js";

/** Draws the text on the next update and gives the scales and the places its pieces are drawn at */
function recordDrawing(layer: ReturnType<typeof createLayer>, text: UIText) {
  const { context } = (text as unknown as { surface: { context: object } }).surface;
  const scales: number[] = [];
  const pieces: [string, number, number][] = [];
  Object.assign(context, {
    scale: (x: number): number => scales.push(x),
    fillText: (piece: string, x: number, y: number): number => pieces.push([piece, x, y]),
  });
  layer.update(0);
  return { scale: scales[scales.length - 1], pieces };
}

const FONT_SIZE = 20;
const CHARACTER = FONT_SIZE * CHARACTER_WIDTH;

function createText(content: string, options: Partial<UITextOptions> = {}) {
  const layer = createLayer({ width: 1000, height: 1000 });
  const text = new UIText(layer, content, {
    padding: 0,
    commonStyle: { fontSize: FONT_SIZE },
    ...options,
  });
  return { layer, text };
}

describe("UIText", () => {
  it("is as wide as its text", () => {
    const { layer, text } = createText("abcd");
    expect(text.width).toBe(4 * CHARACTER);
    layer.destroy();
  });

  it("widens by its letter spacing after every letter", () => {
    const { layer, text } = createText("abcd", {
      commonStyle: { fontSize: FONT_SIZE, letterSpacing: 3 },
    });
    expect(text.width).toBe(4 * CHARACTER + 4 * 3);
    layer.destroy();
  });

  it("widens every space between words by its word spacing", () => {
    const { layer, text } = createText("ab cd ef", {
      commonStyle: { fontSize: FONT_SIZE, wordSpacing: 5 },
    });
    expect(text.width).toBe(8 * CHARACTER + 2 * 5);
    layer.destroy();
  });

  it("grows by its padding", () => {
    const { layer, text } = createText("abcd", { padding: [5, 7] });
    const { text: bare } = createText("abcd");
    expect(text.width).toBe(bare.width + 10);
    expect(text.height).toBe(bare.height + 14);
    layer.destroy();
  });

  it("takes the width of its longest line and a height per line", () => {
    const { layer, text: single } = createText("abcdef");
    const { text: double } = createText("abcdef\nab");
    expect(double.width).toBeCloseTo(single.width, 6);
    expect(double.height).toBeGreaterThan(1.5 * single.height);
    layer.destroy();
  });

  it("wraps words longer than maxLineWidth onto new lines", () => {
    const { layer, text } = createText("aaaa bbbb cccc", { maxLineWidth: 5 * CHARACTER });
    const { text: line } = createText("aaaa");
    expect(text.width).toBeLessThanOrEqual(5 * CHARACTER);
    expect(text.height).toBeGreaterThan(2.5 * line.height);
    layer.destroy();
  });

  it("keeps its size at least one unit for empty text", () => {
    const { layer, text } = createText("");
    expect(text.width).toBeGreaterThanOrEqual(1);
    expect(text.height).toBeGreaterThanOrEqual(1);
    layer.destroy();
  });

  it("lays out again every text whose span style changes, also a style two texts share", () => {
    const { layer, text: first } = createText("ab");
    const second = new UIText(layer, "ab", { padding: 0, commonStyle: { fontSize: FONT_SIZE } });
    second.content[0].style = first.content[0].style;
    layer.update(0);
    first.content[0].style.fontSize = 2 * FONT_SIZE;
    layer.update(0);
    expect(first.width).toBe(4 * CHARACTER);
    expect(second.width).toBe(4 * CHARACTER);
    layer.destroy();
  });

  it("takes the size of new content and reports the new aspect", () => {
    const { layer, text } = createText("ab");
    const aspects: number[] = [];
    text.signalContentAspectChanged.on((aspect) => aspects.push(aspect));
    const height = text.height;
    text.content = "abcdefgh";
    layer.update(0);
    expect(text.width).toBe(8 * CHARACTER);
    expect(text.height).toBe(height);
    expect(aspects).toEqual([text.contentAspect]);
    expect(text.contentAspect).toBeCloseTo(text.width / text.height, 6);
    layer.destroy();
  });

  it("in SCALE mode keeps the aspect of its text when its width is constrained", () => {
    const { layer, text } = createText("abcd", { resizeMode: UITextResizeMode.SCALE });
    const aspect = text.contentAspect;
    new UIAspectConstraint(text);
    new UIWidthConstraint(text, { width: 400 });
    layer.update(0);
    expect(text.width).toBe(400);
    expect(text.height).toBeCloseTo(400 / aspect, 0);
    layer.destroy();
  });

  it("in BREAK mode wraps its text to the width it is given", () => {
    const { layer, text } = createText("aaaa bbbb cccc", { resizeMode: UITextResizeMode.BREAK });
    const oneLine = text.height;
    new UIWidthConstraint(text, { width: 9 * CHARACTER });
    layer.update(0);
    expect(text.height).toBeGreaterThan(1.5 * oneLine);
    layer.destroy();
  });

  it("splits no word at a no-break space", () => {
    const { layer, text } = createText("aaaa\u00A0bbbb", { maxLineWidth: 5 * CHARACTER });
    const { text: line } = createText("aaaa");
    expect(text.height).toBe(line.height);
    layer.destroy();
  });

  it("takes the size of its reserve and solves no constraints when the content changes", () => {
    const { layer, text } = createText("7", { reserve: "0000" });
    new UIAspectConstraint(text);
    layer.update(0);
    const aspects: number[] = [];
    text.signalContentAspectChanged.on((aspect) => aspects.push(aspect));
    const { version } = layer.solverWrapper;
    for (const content of ["1234", "", "far too long for it", "a\nb\nc"]) {
      text.content = content;
      layer.update(0);
    }
    text.content = [{ text: "1", style: { strokes: [{ paint: "#000", thickness: 5 }] } }];
    layer.update(0);
    expect(text.width).toBe(4 * CHARACTER);
    expect(layer.solverWrapper.version).toBe(version);
    expect(aspects).toEqual([]);
    layer.destroy();
  });

  it("reserves the largest width and height of several samples", () => {
    const { layer, text } = createText("a", { reserve: ["abcdef", "ab\nab"] });
    const { text: wide } = createText("abcdef", { lineBox: UITextLineBox.FONT });
    const { text: high } = createText("ab\nab", { lineBox: UITextLineBox.FONT });
    expect(text.width).toBeCloseTo(wide.width, 6);
    expect(text.height).toBeCloseTo(high.height, 6);
    layer.destroy();
  });

  it("follows a new reserve, and its content again once the reserve is emptied", () => {
    const { layer, text } = createText("ab", { reserve: "0000" });
    text.reserve = "000000";
    layer.update(0);
    expect(text.width).toBe(6 * CHARACTER);
    expect(text.lineBox).toBe(UITextLineBox.FONT);
    text.reserve = [];
    layer.update(0);
    expect(text.width).toBe(2 * CHARACTER);
    expect(text.lineBox).toBe(UITextLineBox.GLYPHS);
    layer.destroy();
  });

  it("aligns the content in the reserve by the align of its style", () => {
    for (const [align, x] of [
      ["left", 0],
      ["center", 1.5 * CHARACTER],
      ["right", 3 * CHARACTER],
    ] as const) {
      const { layer, text } = createText("7", {
        reserve: "0000",
        commonStyle: { fontSize: FONT_SIZE, align },
      });
      expect(recordDrawing(layer, text)).toEqual({ scale: 1, pieces: [["7", x, 16]] });
      layer.destroy();
    }
  });

  it("scales content down to its reserve and centers it vertically", () => {
    const { layer, text } = createText("abcdefgh", { reserve: "0000" });
    const { scale, pieces } = recordDrawing(layer, text);
    expect(scale).toBe(0.5);
    expect(pieces).toEqual([["abcdefgh", 0, 10 + 16]]);
    layer.destroy();
  });

  it("wraps content in BREAK mode at the width given to the reserve", () => {
    const { layer, text } = createText("aaaa bbbb", {
      reserve: "aaaa aaaa",
      resizeMode: UITextResizeMode.BREAK,
    });
    new UIWidthConstraint(text, { width: 5 * CHARACTER });
    layer.update(0);
    const { height } = text;
    text.content = "a";
    layer.update(0);
    expect(text.width).toBe(5 * CHARACTER);
    expect(text.height).toBe(height);
    expect(height).toBeGreaterThan(1.5 * FONT_SIZE);
    layer.destroy();
  });

  it("refuses a reserve without visible characters", () => {
    expect(() => createText("ab", { reserve: " " })).toThrow();
    const { layer, text } = createText("ab");
    expect(() => (text.reserve = ["00", ""])).toThrow();
    layer.destroy();
  });

  it("refuses a maxLineWidth that is not positive", () => {
    const { layer, text } = createText("ab");
    expect(() => (text.maxLineWidth = 0)).toThrow();
    expect(() => createText("ab", { maxLineWidth: Number.NaN })).toThrow();
    layer.destroy();
  });
});

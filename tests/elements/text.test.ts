import { describe, expect, it } from "vitest";

import type { UITextOptions } from "../../src/core/index.js";
import {
  UIAspectConstraint,
  UIText,
  UITextResizeMode,
  UIWidthConstraint,
} from "../../src/core/index.js";
import { createLayer } from "../helpers/elements.js";
import { CHARACTER_WIDTH } from "../setup.js";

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

  it("refuses a maxLineWidth that is not positive", () => {
    const { layer, text } = createText("ab");
    expect(() => (text.maxLineWidth = 0)).toThrow();
    expect(() => createText("ab", { maxLineWidth: Number.NaN })).toThrow();
    layer.destroy();
  });
});

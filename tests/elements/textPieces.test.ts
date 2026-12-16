import { describe, expect, it } from "vitest";

import { applyFontStyle } from "../../src/core/elements/UIText/UIText.Font.js";
import { UITextLineBox } from "../../src/core/elements/UIText/UIText.Internal.js";
import { measureTextChunk } from "../../src/core/elements/UIText/UIText.Measuring.js";
import { matchGraphemes, splitGraphemes } from "../../src/core/elements/UIText/UIText.Pieces.js";
import type { UICanvasRenderingContext2D } from "../../src/core/miscellaneous/canvas.js";
import type { UITextStyleConfig } from "../../src/core/miscellaneous/text-style/UITextStyle.Internal.js";
import {
  toCSSFontFamily,
  UITextStyle,
} from "../../src/core/miscellaneous/text-style/UITextStyle.js";
import { CHARACTER_WIDTH } from "../setup.js";

const FONT_SIZE = 20;
const CHARACTER = FONT_SIZE * CHARACTER_WIDTH;

/** Context of the test setup, which adds no letter spacing itself */
function createContext(): UICanvasRenderingContext2D {
  const canvas = document.createElement("canvas") as unknown as HTMLCanvasElement;
  return canvas.getContext("2d") as unknown as UICanvasRenderingContext2D;
}

/** Monospace context that kerns the pair "AV" by 2 pixels, optionally adding letter spacing */
function createKerningContext(nativeLetterSpacing: boolean): UICanvasRenderingContext2D {
  const context: Record<string, unknown> = {
    font: "",
    measureText: (text: string): TextMetrics => {
      const width = [...text].length * CHARACTER - 2 * (text.split("AV").length - 1);
      return {
        width,
        actualBoundingBoxAscent: 16,
        actualBoundingBoxDescent: 4,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: width,
      } as TextMetrics;
    },
  };
  if (nativeLetterSpacing) {
    context.letterSpacing = "0px";
  }
  return context as unknown as UICanvasRenderingContext2D;
}

/** Context whose "1" is 4 pixels wide and lower, "0" 10 pixels and any other character 8 */
function createProportionalContext(): UICanvasRenderingContext2D {
  return {
    font: "",
    measureText: (text: string): TextMetrics => {
      const width = [...text].reduce((sum, c) => sum + (c === "1" ? 4 : c === "0" ? 10 : 8), 0);
      return {
        width,
        actualBoundingBoxAscent: text.includes("0") ? 16 : 15,
        actualBoundingBoxDescent: 0,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: width,
      } as TextMetrics;
    },
  } as unknown as UICanvasRenderingContext2D;
}

function measure(
  text: string,
  style: Partial<UITextStyleConfig>,
  isRTL = false,
  context = createContext(),
): ReturnType<typeof measureTextChunk> {
  const resolved = UITextStyle.resolve(new UITextStyle({ fontSize: FONT_SIZE, ...style }));
  return measureTextChunk(context, text, resolved, UITextLineBox.GLYPHS, isRTL);
}

describe("UIText pieces", () => {
  it("draws a chunk whole when no spacing splits it", () => {
    const { pieces, metrics } = measure("abcd", {});
    expect(pieces).toEqual([{ text: "abcd", x: 0 }]);
    expect(metrics.width).toBe(4 * CHARACTER);
  });

  it("places spaced letters one by one where the context does not space them", () => {
    const { pieces, metrics } = measure("abc", { letterSpacing: 3 });
    expect(pieces.map(({ text, x }) => [text, x])).toEqual([
      ["a", 0],
      ["b", CHARACTER + 3],
      ["c", 2 * (CHARACTER + 3)],
    ]);
    expect(metrics.width).toBe(3 * (CHARACTER + 3));
  });

  it("keeps a chunk whole where the context spaces letters itself", () => {
    const { pieces } = measure("abc", { letterSpacing: 3 }, false, createKerningContext(true));
    expect(pieces).toEqual([{ text: "abc", x: 0 }]);
  });

  it("orders the letters of a right-to-left word from the right", () => {
    const { pieces } = measure("\u05D0\u05D1\u05D2", { letterSpacing: 2 });
    expect(pieces.map(({ text }) => text)).toEqual(["\u05D2", "\u05D1", "\u05D0"]);
    expect(pieces[2].x).toBe(2 * (CHARACTER + 2));
  });

  it("keeps digits inside a right-to-left word left to right", () => {
    const { pieces } = measure("\u05D012", { letterSpacing: 2 }, true);
    expect(pieces.map(({ text }) => text)).toEqual(["1", "2", "\u05D0"]);
  });

  it("keeps an emoji with its modifier as one letter", () => {
    const { pieces } = measure("\u{1F44D}\u{1F3FD}a", { letterSpacing: 2 });
    expect(pieces.map(({ text }) => text)).toEqual(["\u{1F44D}\u{1F3FD}", "a"]);
  });

  it("keeps a word of a joined script whole and unspaced", () => {
    const text = "\u0645\u0631\u062D\u0628\u0627";
    const { pieces, metrics } = measure(text, { letterSpacing: 4 });
    expect(pieces).toEqual([{ text, x: 0 }]);
    expect(metrics.width).toBe(5 * CHARACTER);
  });

  it("keeps the kerning before every spaced letter", () => {
    const { pieces, metrics } = measure(
      "AV",
      { letterSpacing: 1 },
      false,
      createKerningContext(false),
    );
    expect(pieces[1].x).toBe(CHARACTER - 2 + 1);
    expect(metrics.width).toBe(2 * CHARACTER - 2 + 2);
  });

  it("counts the glyph reaching past a negatively spaced end", () => {
    const { metrics } = measure("ab", { letterSpacing: -4 });
    expect(metrics.width).toBe(2 * (CHARACTER - 4));
    expect(metrics.overhangRight).toBe(4);
  });

  it("widens a space by the word spacing", () => {
    const { metrics } = measure(" ", { wordSpacing: 5 });
    expect(metrics.width).toBe(CHARACTER + 5);
  });

  it("widens a no-break space inside a word by the word spacing", () => {
    const { pieces, metrics } = measure("a\u00A0b", { wordSpacing: 5 });
    expect(pieces.map(({ text, x }) => [text, x])).toEqual([
      ["a", 0],
      ["\u00A0", CHARACTER],
      ["b", 2 * CHARACTER + 5],
    ]);
    expect(metrics.width).toBe(3 * CHARACTER + 5);
  });
});

describe("tabular digits", () => {
  const measureTabular = (text: string, isRTL = false) =>
    measure(text, { fontVariantNumeric: "tabular-nums" }, isRTL, createProportionalContext());

  it("stand centered in columns as wide as the widest digit", () => {
    const { pieces, metrics } = measureTabular("+10,7");
    expect(pieces.map(({ text, x }) => [text, x])).toEqual([
      ["+", 0],
      ["1", 8 + 3],
      ["0", 18],
      [",", 28],
      ["7", 36 + 1],
    ]);
    expect(metrics.width).toBe(46);
  });

  it("make numbers with as many digits as large", () => {
    expect(measureTabular("1").metrics).toEqual(measureTabular("0").metrics);
    expect(measureTabular("111").metrics).toEqual(measureTabular("708").metrics);
  });

  it("leave text without digits whole", () => {
    expect(measureTabular("abc").pieces).toEqual([{ text: "abc", x: 0 }]);
  });

  it("leave a keycap whole", () => {
    expect(measureTabular("1\uFE0F\u20E3").pieces).toHaveLength(1);
  });

  it("keep the signs of a number on their side in right-to-left text", () => {
    const order = (text: string): string =>
      measureTabular(text, true)
        .pieces.map((piece) => piece.text)
        .join("");
    expect(order("50%")).toBe("50%");
    expect(order("$1,250")).toBe("$1,250");
    expect(order("\u05D050%")).toBe("50%\u05D0");
  });
});

describe("graphemes", () => {
  const samples = [
    ["e\u0301a", ["e\u0301", "a"]],
    ["\u{1F1FA}\u{1F1E6}\u{1F1E9}\u{1F1EA}", ["\u{1F1FA}\u{1F1E6}", "\u{1F1E9}\u{1F1EA}"]],
    ["\u{1F468}\u200D\u{1F469}\u200D\u{1F467}b", ["\u{1F468}\u200D\u{1F469}\u200D\u{1F467}", "b"]],
    ["\u2764\uFE0Fx", ["\u2764\uFE0F", "x"]],
  ] as const;

  it("are matched close to grapheme clusters without Intl.Segmenter", () => {
    for (const [text, expected] of samples) {
      expect(matchGraphemes(text)).toEqual(expected);
    }
  });

  it("are split by Intl.Segmenter where it exists", () => {
    for (const [text, expected] of samples) {
      expect(splitGraphemes(text)).toEqual(expected);
    }
  });
});

describe("UITextStyle font", () => {
  it("quotes family names and leaves generic families bare", () => {
    expect(toCSSFontFamily("sans-serif")).toBe("sans-serif");
    expect(toCSSFontFamily("Open Sans")).toBe('"Open Sans"');
    expect(toCSSFontFamily(['My "Font"', "Arial", "sans-serif"])).toBe(
      '"My \\"Font\\"", "Arial", sans-serif',
    );
  });

  it("sets the variant and the family list in the canvas font", () => {
    const context = createContext();
    const style = UITextStyle.resolve(
      new UITextStyle({ fontVariant: "small-caps", fontFamily: ["Inter", "sans-serif"] }),
    );
    applyFontStyle(context, style);
    expect(context.font).toBe('normal small-caps normal 16px "Inter", sans-serif');
  });

  it("pads a miter outline by its miter limit", () => {
    const pad = (strokes: UITextStyleConfig["strokes"]): number =>
      new UITextStyle({ strokes }).calculatePadding();
    expect(pad([{ paint: "#000", thickness: 2 }])).toBe(2);
    expect(pad([{ paint: "#000", thickness: 2, join: "miter" }])).toBe(4);
    expect(pad([{ paint: "#000", thickness: 2, join: "miter", miterLimit: 3 }])).toBe(6);
    expect(
      pad([
        { paint: "#000", thickness: 3 },
        { paint: "#000", thickness: 1, join: "miter" },
      ]),
    ).toBe(8);
  });
});

import type { UICanvasRenderingContext2D } from "../../miscellaneous/canvas.js";
import { createCanvas, getCanvas2DContext } from "../../miscellaneous/canvas.js";
import type { UITextSpan } from "../../miscellaneous/text-span/UITextSpan.js";
import type { UIResolvedTextStyle } from "../../miscellaneous/text-style/UITextStyle.Internal.js";
import { UITextStyle } from "../../miscellaneous/text-style/UITextStyle.js";
import { detectBidiClass, reorderVisually } from "./UIText.Bidi.js";
import { applyFontStyle } from "./UIText.Font.js";
import type { UITextChunk, UITextLine, UITextSize } from "./UIText.Interfaces.js";
import { UITextLineBox } from "./UIText.Internal.js";
import { layoutPieces } from "./UIText.Pieces.js";

let measuringContext: UICanvasRenderingContext2D | undefined;

/**
 * Gives the context every text is measured on. Nothing is drawn on it.
 * @throws If the browser gives no 2D context
 */
export function getMeasuringContext(): UICanvasRenderingContext2D {
  measuringContext ??= getCanvas2DContext(createCanvas(1, 1), true, "UIText.getMeasuringContext");
  return measuringContext;
}

/**
 * Splits text into words, single whitespace characters and newlines. No-break spaces stay inside
 * words, so a line never breaks at them.
 */
export function splitTextIntoChunks(text: string): string[] {
  return text.match(/(?:\S|[\u00A0\u2007\u202F])+|\s/g) ?? [];
}

/**
 * Whether a chunk is a single whitespace character other than a newline, a breakable space that
 * may end a line and is not drawn there
 */
function isBreakableSpace(textChunk: UITextChunk): boolean {
  return textChunk.text !== "\n" && /^\s$/.test(textChunk.text);
}

/**
 * Rounds an overhang up to whole pixels. A negative or missing value means none, so a line never
 * gets narrower than its advances.
 */
function ceilOverhang(value: number): number {
  return value > 0 ? Math.ceil(value) : 0;
}

/**
 * Measures a chunk and lays out the pieces it is drawn in. With `UITextLineBox.FONT` the chunk
 * reaches the ascent and descent of its font, or further where its glyphs do. A browser without
 * font metrics measures the glyphs.
 * @param isRTL Whether the paragraph reads right to left
 */
export function measureTextChunk(
  context: UICanvasRenderingContext2D,
  text: string,
  textStyle: UIResolvedTextStyle,
  lineBox: UITextLineBox,
  isRTL: boolean,
): Pick<UITextChunk, "metrics" | "pieces"> {
  applyFontStyle(context, textStyle);

  if (text === "\n") {
    return {
      metrics: {
        width: 1,
        height: textStyle.lineHeight,
        baseline: 0,
        lineHeight: textStyle.lineHeight,
        overhangLeft: 0,
        overhangRight: 0,
      },
      pieces: [],
    };
  }

  const metrics = context.measureText(text);
  const layout = layoutPieces(context, text, textStyle, metrics, isRTL);
  let ascent = Math.ceil(layout.ascent);
  let descent = Math.ceil(layout.descent);
  const width = Math.ceil(layout.advance);

  if (
    lineBox === UITextLineBox.FONT &&
    Number.isFinite(metrics.fontBoundingBoxAscent) &&
    Number.isFinite(metrics.fontBoundingBoxDescent)
  ) {
    ascent = Math.max(ascent, Math.ceil(metrics.fontBoundingBoxAscent));
    descent = Math.max(descent, Math.ceil(metrics.fontBoundingBoxDescent));
  }

  return {
    metrics: {
      width,
      height: ascent + descent,
      baseline: ascent,
      lineHeight: textStyle.lineHeight,
      overhangLeft: ceilOverhang(-layout.inkLeft),
      overhangRight: ceilOverhang(layout.inkRight - width),
    },
    pieces: layout.pieces,
  };
}

/**
 * Builds a line from its chunks in logical order. The width spans the glyphs, not only their
 * advances. The left overhang of the visually first chunk and the right overhang of the visually
 * last one are part of it, so italic and swash glyphs at the line edges are not cut.
 * @param chunks Chunks of the line without trailing spaces
 * @param emptyLineHeight Line height used when the line has no chunks
 */
function buildTextLine(chunks: UITextChunk[], emptyLineHeight: number, isRTL: boolean): UITextLine {
  if (chunks.length === 0) {
    return {
      chunks,
      width: 0,
      height: 0,
      baseline: 0,
      lineHeight: emptyLineHeight,
      overhangLeft: 0,
      overhangRight: 0,
    };
  }

  let advance = 0;
  let ascent = 0;
  let descent = 0;
  let lineHeight = 0;

  for (const chunk of chunks) {
    advance += chunk.metrics.width;
    ascent = Math.max(ascent, chunk.metrics.baseline);
    descent = Math.max(descent, chunk.metrics.height - chunk.metrics.baseline);
    lineHeight = Math.max(lineHeight, chunk.metrics.lineHeight);
  }

  const visualChunks = reorderVisually(chunks, isRTL);
  const overhangLeft = visualChunks[0].metrics.overhangLeft;
  const overhangRight = visualChunks[visualChunks.length - 1].metrics.overhangRight;

  return {
    chunks,
    width: overhangLeft + advance + overhangRight,
    height: ascent + descent,
    baseline: ascent,
    lineHeight,
    overhangLeft,
    overhangRight,
  };
}

/**
 * Removes breakable spaces from the end of a line
 * @returns The given array if there are none
 */
function trimTrailingSpaces(chunks: UITextChunk[]): UITextChunk[] {
  let end = chunks.length;
  while (end > 0 && isBreakableSpace(chunks[end - 1])) {
    end--;
  }
  return end === chunks.length ? chunks : chunks.slice(0, end);
}

/**
 * Builds text lines with word wrapping.
 * Spaces behave as in a browser: a space never moves to the next line by itself, spaces at the
 * end of a line are not part of it, and a line made by wrapping does not start with a space.
 * Spaces at the start of the text and after a newline are kept. A newline always ends a line,
 * so two newlines in a row leave an empty line.
 * @param maxWidth Maximum line width in pixels
 */
export function buildTextLines(
  maxWidth: number,
  textChunks: UITextChunk[],
  isRTL: boolean,
): UITextLine[] {
  const lines: UITextLine[] = [];
  let currentLine: UITextChunk[] = [];
  let currentLineHeight = 0;
  let isWrapped = false;

  const pushLine = (): void => {
    lines.push(buildTextLine(trimTrailingSpaces(currentLine), currentLineHeight, isRTL));
    currentLine = [];
    currentLineHeight = 0;
  };

  for (const textChunk of textChunks) {
    if (textChunk.text === "\n") {
      currentLineHeight = Math.max(currentLineHeight, textChunk.metrics.lineHeight);
      pushLine();
      isWrapped = false;
      continue;
    }

    if (isBreakableSpace(textChunk)) {
      if (!(isWrapped && currentLine.length === 0)) {
        currentLine.push(textChunk);
        currentLineHeight = Math.max(currentLineHeight, textChunk.metrics.lineHeight);
      }
      continue;
    }

    const candidate =
      trimTrailingSpaces(currentLine).length === 0 ? null : [...currentLine, textChunk];
    if (candidate && buildTextLine(candidate, 0, isRTL).width > maxWidth) {
      pushLine();
      isWrapped = true;
    }

    currentLine.push(textChunk);
    currentLineHeight = Math.max(currentLineHeight, textChunk.metrics.lineHeight);
  }

  if (trimTrailingSpaces(currentLine).length > 0) {
    pushLine();
  }

  return lines;
}

/**
 * Calculates the total size of the lines. The box spans from the ascent of the first line to the
 * descent of the last one.
 */
export function calculateTextSize(lines: UITextLine[]): UITextSize {
  if (lines.length === 0) {
    return { width: 0, height: 0 };
  }

  const maxLineWidth = Math.max(...lines.map((line) => line.width));
  const lastLine = lines[lines.length - 1];
  let totalHeight = lines[0].baseline;

  for (let i = 1; i < lines.length; i++) {
    totalHeight += lines[i].lineHeight;
  }

  return { width: maxLineWidth, height: totalHeight + lastLine.height - lastLine.baseline };
}

/**
 * Builds measured text chunks from spans.
 * @param commonStyle Fallback style
 * @param lineBox What the height of a line follows
 */
export function buildTextChunks(
  context: UICanvasRenderingContext2D,
  textSpans: UITextSpan[],
  commonStyle: UITextStyle,
  isRTL: boolean,
  lineBox: UITextLineBox,
): UITextChunk[] {
  context.direction = isRTL ? "rtl" : "ltr";
  context.textAlign = "left";

  const textChunks: UITextChunk[] = [];

  for (const textSpan of textSpans) {
    const textStyle = UITextStyle.resolve(textSpan.style, commonStyle);

    for (const textChunk of splitTextIntoChunks(textSpan.text)) {
      const { metrics, pieces } = measureTextChunk(context, textChunk, textStyle, lineBox, isRTL);
      textChunks.push({
        text: textChunk,
        style: textStyle,
        metrics,
        pieces,
        bidiClass: detectBidiClass(textChunk),
      });
    }
  }

  return textChunks;
}

/**
 * Lays the chunks out into lines and measures their total size.
 * @param maxLineWidth Maximum line width in pixels
 */
export function calculateTextContentParameters(
  textChunks: UITextChunk[],
  maxLineWidth: number,
  isRTL: boolean,
): { lines: UITextLine[]; size: UITextSize } {
  const lines = buildTextLines(maxLineWidth, textChunks, isRTL);
  const size = calculateTextSize(lines);
  return { lines, size };
}

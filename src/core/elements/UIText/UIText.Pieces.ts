import type { UICanvasRenderingContext2D } from "../../miscellaneous/canvas.js";
import type { UIResolvedTextStyle } from "../../miscellaneous/text-style/UITextStyle.Internal.js";
import { detectBidiClass, reorderVisually } from "./UIText.Bidi.js";
import { hasNativeLetterSpacing } from "./UIText.Font.js";
import type { UITextPiece } from "./UIText.Interfaces.js";

/**
 * Characters word spacing is added to, as in CSS: space, no-break space and Ethiopic wordspace.
 * The group keeps them in the result of `split`.
 */
const WORD_SEPARATOR_PATTERN = /([\u0020\u00A0\u1361])/;

/**
 * Scripts whose letters join or change shape with their neighbours, so letters drawn one by one
 * lose their shapes
 */
const SHAPED_SCRIPT_PATTERN =
  /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Nko}\p{Script=Mandaic}\p{Script=Adlam}\p{Script=Mongolian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Myanmar}\p{Script=Khmer}\p{Script=Tibetan}]/u;

/**
 * Close to an extended grapheme cluster: a flag of two regional indicators, or a character with
 * the marks, emoji modifiers and zero width joined characters after it
 */
const GRAPHEME_PATTERN =
  /\p{Regional_Indicator}{2}|[\s\S](?:[\p{M}\p{Emoji_Modifier}]|\u200D[\s\S])*/gu;

interface UIGraphemeSegmenter {
  segment(text: string): Iterable<{ readonly segment: string }>;
}

type UIGraphemeSegmenterConstructor = new (
  locales: undefined,
  options: { granularity: "grapheme" },
) => UIGraphemeSegmenter;

/** `Intl.Segmenter` for graphemes, null where the browser has none, created on first use */
let graphemeSegmenter: UIGraphemeSegmenter | null | undefined;

/** Text of a piece with the spacing that follows it */
interface UIPieceText {
  readonly text: string;
  /** Spacing after the piece, in pixels */
  readonly spacing: number;
}

/** Piece being laid out, in logical order */
interface UIPieceDraft {
  readonly text: string;
  readonly bidiClass: number;
  /** Advance with the spacing after it, in pixels */
  readonly advance: number;
  /** How far the glyphs reach left of the start of the advance, in pixels */
  readonly left: number;
  /** How far the glyphs reach right of the start of the advance, in pixels */
  readonly right: number;
}

/** Horizontal layout of a chunk */
export interface UIPieceLayout {
  /** Pieces in visual order */
  pieces: readonly UITextPiece[];
  /** Advance of the whole chunk with its spacing, in pixels */
  advance: number;
  /** Leftmost reach of the glyphs from the left edge of the advance, in pixels */
  inkLeft: number;
  /** Rightmost reach of the glyphs from the left edge of the advance, in pixels */
  inkRight: number;
}

/** Splits text into graphemes by the approximation of `GRAPHEME_PATTERN` */
export function matchGraphemes(text: string): string[] {
  return text.match(GRAPHEME_PATTERN) ?? [];
}

/** Splits text into graphemes, by `Intl.Segmenter` where the browser has it */
export function splitGraphemes(text: string): string[] {
  if (graphemeSegmenter === undefined) {
    const segmenterConstructor = (
      Intl as unknown as Record<string, UIGraphemeSegmenterConstructor | undefined>
    ).Segmenter;
    graphemeSegmenter =
      segmenterConstructor === undefined
        ? null
        : new segmenterConstructor(undefined, { granularity: "grapheme" });
  }
  if (graphemeSegmenter === null) {
    return matchGraphemes(text);
  }
  return Array.from(graphemeSegmenter.segment(text), ({ segment }) => segment);
}

function isWordSeparator(text: string): boolean {
  return text.length === 1 && WORD_SEPARATOR_PATTERN.test(text);
}

/**
 * Splits a chunk into its pieces, in logical order. Letters are split when the letter spacing is
 * laid out by hand and the chunk holds no shaped script. Word separators are split off when word
 * spacing widens them. Any other chunk is one piece.
 */
function splitIntoPieceTexts(
  context: UICanvasRenderingContext2D,
  text: string,
  style: UIResolvedTextStyle,
): UIPieceText[] {
  const wordSpacing = (pieceText: string): number =>
    isWordSeparator(pieceText) ? style.wordSpacing : 0;

  if (
    style.letterSpacing !== 0 &&
    !hasNativeLetterSpacing(context) &&
    !SHAPED_SCRIPT_PATTERN.test(text)
  ) {
    return splitGraphemes(text).map((letter) => ({
      text: letter,
      spacing: style.letterSpacing + wordSpacing(letter),
    }));
  }
  const texts =
    style.wordSpacing === 0
      ? [text]
      : text.split(WORD_SEPARATOR_PATTERN).filter((pieceText) => pieceText !== "");
  return texts.map((pieceText) => ({ text: pieceText, spacing: wordSpacing(pieceText) }));
}

/**
 * Lays out the pieces of a chunk with the font set on the context. Each piece starts where the
 * text before it ends with the kerning to it, measured on the joined text, and its spacing
 * follows it. Pieces are ordered visually by the same bidi rules as the chunks of a line.
 * @param whole Metrics of the whole chunk
 * @param isRTL Whether the paragraph reads right to left
 */
export function layoutPieces(
  context: UICanvasRenderingContext2D,
  text: string,
  style: UIResolvedTextStyle,
  whole: TextMetrics,
  isRTL: boolean,
): UIPieceLayout {
  const pieceTexts = splitIntoPieceTexts(context, text, style);

  if (pieceTexts.length === 1) {
    return {
      pieces: [{ text, x: 0 }],
      advance: whole.width + pieceTexts[0].spacing,
      inkLeft: -whole.actualBoundingBoxLeft,
      inkRight: whole.actualBoundingBoxRight,
    };
  }

  const metrics = pieceTexts.map((piece) => context.measureText(piece.text));
  const starts: number[] = [0];
  let prefix = pieceTexts[0].text;
  for (let i = 1; i < pieceTexts.length; i++) {
    starts.push(context.measureText(prefix + pieceTexts[i].text).width - metrics[i].width);
    prefix += pieceTexts[i].text;
  }
  starts.push(whole.width);

  const drafts: UIPieceDraft[] = pieceTexts.map((piece, i) => ({
    text: piece.text,
    bidiClass: detectBidiClass(piece.text),
    advance: starts[i + 1] - starts[i] + piece.spacing,
    left: metrics[i].actualBoundingBoxLeft,
    right: metrics[i].actualBoundingBoxRight,
  }));

  const pieces: UITextPiece[] = [];
  let x = 0;
  let inkLeft = Infinity;
  let inkRight = -Infinity;
  for (const draft of reorderVisually(drafts, isRTL)) {
    pieces.push({ text: draft.text, x });
    inkLeft = Math.min(inkLeft, x - draft.left);
    inkRight = Math.max(inkRight, x + draft.right);
    x += draft.advance;
  }

  return { pieces, advance: x, inkLeft, inkRight };
}

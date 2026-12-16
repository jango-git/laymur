import type { UITextSpanConfig } from "../../miscellaneous/text-span/UITextSpan.Internal.js";
import type { UIResolvedTextStyle } from "../../miscellaneous/text-style/UITextStyle.Internal.js";

/** Text as a string, a span config or an array of them */
export type UITextContent = (UITextSpanConfig | string)[] | UITextSpanConfig | string;

export interface UITextSize {
  /** Width in pixels */
  width: number;
  /** Height in pixels */
  height: number;
}

export interface UIChunkMetrics extends UITextSize {
  /** Baseline offset from top in pixels */
  baseline: number;
  /** Line height in pixels */
  lineHeight: number;
  /** How far the glyphs reach left of the start of the advance, in pixels */
  overhangLeft: number;
  /** How far the glyphs reach right of the end of the advance, in pixels */
  overhangRight: number;
}

/** Part of a chunk drawn with one canvas call */
export interface UITextPiece {
  readonly text: string;
  /** Offset of its advance from the left edge of the chunk advance, in pixels */
  readonly x: number;
}

export interface UITextChunk {
  text: string;
  style: UIResolvedTextStyle;
  metrics: UIChunkMetrics;
  /** Parts the chunk is drawn in, the whole text as one part unless spacing splits it */
  pieces: readonly UITextPiece[];
  /** Resolved bidirectional class used for visual reordering */
  bidiClass: number;
}

/** Where the text goes on the canvas */
export interface UITextPlacement {
  /** Scale the text is drawn at */
  readonly scale: number;
  /** Left edge of the box the lines are aligned in, in pixels of the scaled text */
  readonly x: number;
  /** Top edge of the first line, in pixels of the scaled text */
  readonly y: number;
  /** Width of the box the lines are aligned in, in pixels of the scaled text */
  readonly width: number;
}

export interface UITextLine extends UIChunkMetrics {
  chunks: UITextChunk[];
}

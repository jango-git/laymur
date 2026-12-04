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

export interface UITextChunk {
  text: string;
  style: UIResolvedTextStyle;
  metrics: UIChunkMetrics;
  /** Resolved bidirectional class used for visual reordering */
  bidiClass: number;
}

export interface UITextLine extends UIChunkMetrics {
  chunks: UITextChunk[];
}

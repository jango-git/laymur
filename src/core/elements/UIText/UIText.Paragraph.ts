import type { UICanvasRenderingContext2D } from "../../miscellaneous/canvas.js";
import type { UITextSpan } from "../../miscellaneous/text-span/UITextSpan.js";
import type { UITextStyle } from "../../miscellaneous/text-style/UITextStyle.js";
import { detectIsRTL } from "./UIText.Bidi.js";
import type { UITextChunk, UITextLine, UITextSize } from "./UIText.Interfaces.js";
import type { UITextLineBox } from "./UIText.Internal.js";
import { UITextDirection } from "./UIText.Internal.js";
import { buildTextChunks, calculateTextContentParameters } from "./UIText.Measuring.js";

/** Text broken into lines */
export interface UITextLayout {
  readonly lines: UITextLine[];
  /** Size without padding */
  readonly size: UITextSize;
}

/** Measured text that is broken into lines at any width. Keeps the lines of the last width. */
export class UITextParagraph {
  /** Whether the text reads right to left */
  public readonly isRTL: boolean;
  private readonly chunks: UITextChunk[];
  private lastMaxWidth = Number.NaN;
  private lastLayout: UITextLayout | undefined;

  /**
   * @param context Context the text is measured on
   * @param commonStyle Fallback style of the spans
   */
  constructor(
    context: UICanvasRenderingContext2D,
    spans: UITextSpan[],
    commonStyle: UITextStyle,
    direction: UITextDirection,
    lineBox: UITextLineBox,
  ) {
    this.isRTL =
      direction === UITextDirection.AUTO ? detectIsRTL(spans) : direction === UITextDirection.RTL;
    this.chunks = buildTextChunks(context, spans, commonStyle, this.isRTL, lineBox);
  }

  /** @param maxWidth Maximum line width in pixels */
  public layout(maxWidth: number): UITextLayout {
    if (this.lastLayout === undefined || maxWidth !== this.lastMaxWidth) {
      this.lastLayout = calculateTextContentParameters(this.chunks, maxWidth, this.isRTL);
      this.lastMaxWidth = maxWidth;
    }
    return this.lastLayout;
  }
}

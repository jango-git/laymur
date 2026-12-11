import type { UICanvasRenderingContext2D } from "../../miscellaneous/canvas.js";
import type { UIResolvedTextStyle } from "../../miscellaneous/text-style/UITextStyle.Internal.js";
import { toCSSFontFamily } from "../../miscellaneous/text-style/UITextStyle.js";

/** Whether the context adds letter spacing itself. Older browsers have no such property. */
export function hasNativeLetterSpacing(context: UICanvasRenderingContext2D): boolean {
  return "letterSpacing" in context;
}

/** Sets the font of a style on a context, with its letter spacing where the context adds it */
export function applyFontStyle(
  context: UICanvasRenderingContext2D,
  textStyle: UIResolvedTextStyle,
): void {
  context.font = `${textStyle.fontStyle} ${textStyle.fontVariant} ${textStyle.fontWeight} ${textStyle.fontSize}px ${toCSSFontFamily(textStyle.fontFamily)}`;
  if (hasNativeLetterSpacing(context)) {
    context.letterSpacing = `${textStyle.letterSpacing}px`;
  }
}

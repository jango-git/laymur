import type { UIColorConfig } from "../color/UIColor.Internal.js";
import type { UILineJoin, UIPaint, UIPaintConfig } from "../paint/UIPaint.Internal.js";

/** Text alignment. `start` and `end` are resolved against the text direction. */
export type UITextAlign = "start" | "left" | "center" | "right" | "end";

export type UITextFontStyle = "normal" | "italic" | "oblique";

/** `small-caps` draws lowercase letters as small capitals, synthesized when the font has none */
export type UITextFontVariant = "normal" | "small-caps";

/**
 * `tabular-nums` gives the digits 0 to 9 the same room, as in CSS, so numbers with as many digits
 * are as large and their digits stand in columns
 */
export type UITextFontVariantNumeric = "normal" | "tabular-nums";

/**
 * A font family name, or names in order of preference. A generic family (`serif`, `sans-serif`,
 * `monospace`, `system-ui` and the like) is taken as the generic family, any other name as a
 * font of that name.
 */
export type UITextFontFamily = string | readonly string[];

export type UITextFontWeight = "normal" | "bold" | "bolder" | "lighter" | number;

/** Box a gradient of the fill or of a stroke is laid over */
export enum UITextPaintBox {
  /** Each line, as high as its line box (see `UIText.lineBox`) */
  LINE = 0,
  /** The whole text without its padding */
  TEXT = 1,
}

/** Outline around the glyphs */
export interface UITextStrokeConfig {
  /** Color or gradient of the outline */
  paint: UIPaintConfig;
  /** Width of the outline outside the glyphs, or outside the previous outline, in pixels */
  thickness: number;
  /** How the corners are joined. Round by default. */
  join?: UILineJoin;
  /**
   * With a miter join, how far a corner may reach, in widths of the outlines up to this one.
   * Sharper corners are beveled. 2 by default, and the auto padding of a text grows by it.
   */
  miterLimit?: number;
}

/** Outline around the glyphs, as stored by a style */
export interface UITextStroke {
  /** Color or gradient of the outline */
  readonly paint: UIPaint;
  /** Width of the outline outside the glyphs, or outside the previous outline, in pixels */
  readonly thickness: number;
  /** How the corners are joined */
  readonly join: UILineJoin;
  /** With a miter join, how far a corner may reach, in widths of the outlines up to this one */
  readonly miterLimit: number;
}

/**
 * Shadow cast by the glyphs together with their outlines. A shadow without an offset and with a
 * blur is a glow.
 */
export interface UITextShadowConfig {
  /** Shadow color. A string is a `UIColor` name or a CSS color. */
  color: UIColorConfig;
  /** Horizontal offset in pixels, 0 by default */
  offsetX?: number;
  /** Vertical offset in pixels, down is positive, 0 by default */
  offsetY?: number;
  /** Blur radius in pixels, 0 by default */
  blur?: number;
}

/** Shadow, as stored by a style */
export interface UITextShadow {
  /** Shadow color as a CSS color */
  readonly color: string;
  /** Horizontal offset in pixels */
  readonly offsetX: number;
  /** Vertical offset in pixels, down is positive */
  readonly offsetY: number;
  /** Blur radius in pixels */
  readonly blur: number;
}

export interface UITextStyleConfig {
  /** Color or gradient of the glyphs. A string is a `UIColor` name or a CSS color. */
  color: UIPaintConfig;
  /** Box the gradients of the fill and of the strokes are laid over */
  paintBox: UITextPaintBox;
  align: UITextAlign;

  fontFamily: UITextFontFamily;
  /** Font size in pixels */
  fontSize: number;
  fontStyle: UITextFontStyle;
  fontVariant: UITextFontVariant;
  /**
   * `tabular-nums` gives the digits 0 to 9 the same room, so numbers with as many digits are as
   * large and their digits stand in columns. Every digit is as wide as the widest one of the font.
   */
  fontVariantNumeric: UITextFontVariantNumeric;
  fontWeight: UITextFontWeight;
  /**
   * Line height in pixels, the distance between baselines, not a multiple of the font size.
   * Defaults to 1.2 times the font size.
   */
  lineHeight: number;
  /**
   * Extra space after every letter in pixels, negative to bring letters together, 0 by default.
   * Browsers without `letterSpacing` on a 2D canvas get the letters placed one by one. There,
   * words in scripts whose letters join or combine, such as Arabic and Devanagari, keep their
   * letters together and get no letter spacing.
   */
  letterSpacing: number;
  /**
   * Extra space added to every space and no-break space in pixels, negative to bring words
   * together, 0 by default. A space that ends a line is not part of it.
   */
  wordSpacing: number;

  /**
   * Outlines from the innermost to the outermost. Each one lies outside the previous one, so the
   * text is as wide as the sum of their thicknesses on each side.
   */
  strokes: readonly UITextStrokeConfig[];
  /** Shadows and glows, the first one on top */
  shadows: readonly UITextShadowConfig[];
}

/** Text style with every property resolved, as the text is measured and drawn with */
export interface UIResolvedTextStyle {
  color: UIPaint;
  paintBox: UITextPaintBox;
  align: UITextAlign;
  fontFamily: UITextFontFamily;
  fontSize: number;
  fontStyle: UITextFontStyle;
  fontVariant: UITextFontVariant;
  fontVariantNumeric: UITextFontVariantNumeric;
  fontWeight: UITextFontWeight;
  lineHeight: number;
  letterSpacing: number;
  wordSpacing: number;
  strokes: readonly UITextStroke[];
  shadows: readonly UITextShadow[];
}

export const TEXT_STYLE_DEFAULT_COLOR = "#000000";
export const TEXT_STYLE_DEFAULT_PAINT_BOX = UITextPaintBox.LINE;
export const TEXT_STYLE_DEFAULT_ALIGN = "start" as const;
export const TEXT_STYLE_DEFAULT_FONT_FAMILY = "Arial";
export const TEXT_STYLE_DEFAULT_FONT_SIZE = 16;
export const TEXT_STYLE_DEFAULT_FONT_STYLE = "normal" as const;
export const TEXT_STYLE_DEFAULT_FONT_VARIANT = "normal" as const;
export const TEXT_STYLE_DEFAULT_FONT_VARIANT_NUMERIC = "normal" as const;
export const TEXT_STYLE_DEFAULT_FONT_WEIGHT = "normal" as const;
export const TEXT_STYLE_DEFAULT_LINE_HEIGHT = 1.2;
export const TEXT_STYLE_DEFAULT_LETTER_SPACING = 0;
export const TEXT_STYLE_DEFAULT_WORD_SPACING = 0;
export const TEXT_STYLE_DEFAULT_STROKES: readonly UITextStroke[] = Object.freeze([]);
export const TEXT_STYLE_DEFAULT_SHADOWS: readonly UITextShadow[] = Object.freeze([]);
export const TEXT_STYLE_DEFAULT_STROKE_JOIN = "round" as const;
export const TEXT_STYLE_DEFAULT_STROKE_MITER_LIMIT = 2;

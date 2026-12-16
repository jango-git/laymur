import {
  assertValidNonNegativeNumber,
  assertValidNumber,
  assertValidPositiveNumber,
} from "../asserts.js";
import { toCanvasColor } from "../color/canvasColor.js";
import type { UIPaint, UIPaintConfig } from "../paint/UIPaint.Internal.js";
import { resolvePaint } from "../paint/UIPaint.js";
import type {
  UIResolvedTextStyle,
  UITextAlign,
  UITextFontFamily,
  UITextFontStyle,
  UITextFontVariant,
  UITextFontVariantNumeric,
  UITextFontWeight,
  UITextPaintBox,
  UITextShadow,
  UITextShadowConfig,
  UITextStroke,
  UITextStrokeConfig,
  UITextStyleConfig,
} from "./UITextStyle.Internal.js";
import {
  TEXT_STYLE_DEFAULT_ALIGN,
  TEXT_STYLE_DEFAULT_COLOR,
  TEXT_STYLE_DEFAULT_FONT_FAMILY,
  TEXT_STYLE_DEFAULT_FONT_SIZE,
  TEXT_STYLE_DEFAULT_FONT_STYLE,
  TEXT_STYLE_DEFAULT_FONT_VARIANT,
  TEXT_STYLE_DEFAULT_FONT_VARIANT_NUMERIC,
  TEXT_STYLE_DEFAULT_FONT_WEIGHT,
  TEXT_STYLE_DEFAULT_LETTER_SPACING,
  TEXT_STYLE_DEFAULT_LINE_HEIGHT,
  TEXT_STYLE_DEFAULT_PAINT_BOX,
  TEXT_STYLE_DEFAULT_SHADOWS,
  TEXT_STYLE_DEFAULT_STROKE_JOIN,
  TEXT_STYLE_DEFAULT_STROKE_MITER_LIMIT,
  TEXT_STYLE_DEFAULT_STROKES,
  TEXT_STYLE_DEFAULT_WORD_SPACING,
} from "./UITextStyle.Internal.js";

type UITextStyleKey = keyof UIResolvedTextStyle;

/** Value of every property after `setDefaults` */
const TEXT_STYLE_DEFAULTS: Readonly<UIResolvedTextStyle> = {
  color: TEXT_STYLE_DEFAULT_COLOR,
  paintBox: TEXT_STYLE_DEFAULT_PAINT_BOX,
  align: TEXT_STYLE_DEFAULT_ALIGN,
  fontFamily: TEXT_STYLE_DEFAULT_FONT_FAMILY,
  fontSize: TEXT_STYLE_DEFAULT_FONT_SIZE,
  fontStyle: TEXT_STYLE_DEFAULT_FONT_STYLE,
  fontVariant: TEXT_STYLE_DEFAULT_FONT_VARIANT,
  fontVariantNumeric: TEXT_STYLE_DEFAULT_FONT_VARIANT_NUMERIC,
  fontWeight: TEXT_STYLE_DEFAULT_FONT_WEIGHT,
  lineHeight: TEXT_STYLE_DEFAULT_FONT_SIZE * TEXT_STYLE_DEFAULT_LINE_HEIGHT,
  letterSpacing: TEXT_STYLE_DEFAULT_LETTER_SPACING,
  wordSpacing: TEXT_STYLE_DEFAULT_WORD_SPACING,
  strokes: TEXT_STYLE_DEFAULT_STROKES,
  shadows: TEXT_STYLE_DEFAULT_SHADOWS,
};

const TEXT_STYLE_KEYS = Object.keys(TEXT_STYLE_DEFAULTS) as UITextStyleKey[];

/** Font families CSS takes as generic families when written without quotes */
const GENERIC_FONT_FAMILIES: ReadonlySet<string> = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "math",
  "emoji",
  "fangsong",
]);

function listFontFamilies(fontFamily: UITextFontFamily): readonly string[] {
  return typeof fontFamily === "string" ? [fontFamily] : fontFamily;
}

/**
 * Writes font family names as a CSS family list. Names are quoted, generic families are not.
 * @internal
 */
export function toCSSFontFamily(fontFamily: UITextFontFamily): string {
  return listFontFamilies(fontFamily)
    .map((name) =>
      GENERIC_FONT_FAMILIES.has(name.toLowerCase()) ? name : `"${name.replace(/["\\]/g, "\\$&")}"`,
    )
    .join(", ");
}

function resolveFontFamily(fontFamily: UITextFontFamily): UITextFontFamily {
  if (process.env.NODE_ENV !== "production") {
    const names = listFontFamilies(fontFamily);
    if (names.length === 0 || names.some((name) => name.trim() === "")) {
      throw new Error("UITextStyle.fontFamily: names must not be empty");
    }
  }
  return typeof fontFamily === "string" ? fontFamily : Object.freeze([...fontFamily]);
}

function assignDefined<K extends UITextStyleKey>(
  style: UIResolvedTextStyle,
  key: K,
  value: UIResolvedTextStyle[K] | undefined,
): void {
  if (value !== undefined) {
    style[key] = value;
  }
}

function resolveStrokes(strokes: readonly UITextStrokeConfig[]): readonly UITextStroke[] {
  return Object.freeze(
    strokes.map((stroke) => {
      const miterLimit = stroke.miterLimit ?? TEXT_STYLE_DEFAULT_STROKE_MITER_LIMIT;
      assertValidNonNegativeNumber(stroke.thickness, "UITextStyle.strokes.thickness");
      assertValidPositiveNumber(miterLimit, "UITextStyle.strokes.miterLimit");
      return Object.freeze({
        paint: resolvePaint(stroke.paint),
        thickness: stroke.thickness,
        join: stroke.join ?? TEXT_STYLE_DEFAULT_STROKE_JOIN,
        miterLimit,
      });
    }),
  );
}

function resolveShadows(shadows: readonly UITextShadowConfig[]): readonly UITextShadow[] {
  return Object.freeze(
    shadows.map((shadow) => {
      const offsetX = shadow.offsetX ?? 0;
      const offsetY = shadow.offsetY ?? 0;
      const blur = shadow.blur ?? 0;
      assertValidNumber(offsetX, "UITextStyle.shadows.offsetX");
      assertValidNumber(offsetY, "UITextStyle.shadows.offsetY");
      assertValidNonNegativeNumber(blur, "UITextStyle.shadows.blur");
      return Object.freeze({ color: toCanvasColor(shadow.color), offsetX, offsetY, blur });
    }),
  );
}

/**
 * Text style of a span or of a whole text. Properties left undefined are taken from the
 * fallback style, the common style of the text for a span, then from the defaults. Lists of
 * strokes and shadows are taken as a whole.
 */
export class UITextStyle {
  private readonly values: Partial<UIResolvedTextStyle> = {};
  private versionInternal = 0;

  /** @param config Properties left out stay undefined */
  constructor(config?: Partial<UITextStyleConfig>) {
    this.color = config?.color;
    this.paintBox = config?.paintBox;
    this.align = config?.align;
    this.fontFamily = config?.fontFamily;
    this.fontSize = config?.fontSize;
    this.fontStyle = config?.fontStyle;
    this.fontVariant = config?.fontVariant;
    this.fontVariantNumeric = config?.fontVariantNumeric;
    this.fontWeight = config?.fontWeight;
    this.lineHeight = config?.lineHeight;
    this.letterSpacing = config?.letterSpacing;
    this.wordSpacing = config?.wordSpacing;
    this.strokes = config?.strokes;
    this.shadows = config?.shadows;
  }

  /** Color or gradient of the glyphs. A color is kept as a CSS string. */
  public get color(): UIPaint | undefined {
    return this.values.color;
  }

  /** Box the gradients of the fill and of the strokes are laid over */
  public get paintBox(): UITextPaintBox | undefined {
    return this.values.paintBox;
  }

  public get align(): UITextAlign | undefined {
    return this.values.align;
  }

  /** A font family name, or names in order of preference */
  public get fontFamily(): UITextFontFamily | undefined {
    return this.values.fontFamily;
  }

  /** Font size in pixels */
  public get fontSize(): number | undefined {
    return this.values.fontSize;
  }

  public get fontStyle(): UITextFontStyle | undefined {
    return this.values.fontStyle;
  }

  public get fontVariant(): UITextFontVariant | undefined {
    return this.values.fontVariant;
  }

  public get fontVariantNumeric(): UITextFontVariantNumeric | undefined {
    return this.values.fontVariantNumeric;
  }

  public get fontWeight(): UITextFontWeight | undefined {
    return this.values.fontWeight;
  }

  /** Line height in pixels, the distance between baselines */
  public get lineHeight(): number | undefined {
    return this.values.lineHeight;
  }

  /** Extra space after every letter in pixels */
  public get letterSpacing(): number | undefined {
    return this.values.letterSpacing;
  }

  /** Extra space added to every space and no-break space in pixels */
  public get wordSpacing(): number | undefined {
    return this.values.wordSpacing;
  }

  /** Outlines from the innermost to the outermost */
  public get strokes(): readonly UITextStroke[] | undefined {
    return this.values.strokes;
  }

  /** Shadows and glows, the first one on top */
  public get shadows(): readonly UITextShadow[] | undefined {
    return this.values.shadows;
  }

  /** Grows with every change, to compare with a value seen before */
  public get version(): number {
    return this.versionInternal;
  }

  /** Color or gradient of the glyphs. A string is a `UIColor` name or a CSS color. */
  public set color(value: UIPaintConfig | undefined) {
    this.setValue("color", value === undefined ? undefined : resolvePaint(value));
  }

  /** Box the gradients of the fill and of the strokes are laid over */
  public set paintBox(value: UITextPaintBox | undefined) {
    this.setValue("paintBox", value);
  }

  public set align(value: UITextAlign | undefined) {
    this.setValue("align", value);
  }

  /**
   * A font family name, or names in order of preference. A generic family such as `sans-serif`
   * is taken as the generic family, any other name as a font of that name.
   */
  public set fontFamily(value: UITextFontFamily | undefined) {
    this.setValue("fontFamily", value === undefined ? undefined : resolveFontFamily(value));
  }

  /** Font size in pixels */
  public set fontSize(value: number | undefined) {
    if (value !== undefined) {
      assertValidPositiveNumber(value, "UITextStyle.fontSize");
    }
    this.setValue("fontSize", value);
  }

  public set fontStyle(value: UITextFontStyle | undefined) {
    this.setValue("fontStyle", value);
  }

  /** `small-caps` draws lowercase letters as small capitals */
  public set fontVariant(value: UITextFontVariant | undefined) {
    this.setValue("fontVariant", value);
  }

  /** `tabular-nums` gives the digits 0 to 9 the same room */
  public set fontVariantNumeric(value: UITextFontVariantNumeric | undefined) {
    this.setValue("fontVariantNumeric", value);
  }

  public set fontWeight(value: UITextFontWeight | undefined) {
    if (typeof value === "number") {
      assertValidPositiveNumber(value, "UITextStyle.fontWeight");
    }
    this.setValue("fontWeight", value);
  }

  /** Line height in pixels, the distance between baselines */
  public set lineHeight(value: number | undefined) {
    if (value !== undefined) {
      assertValidNumber(value, "UITextStyle.lineHeight");
    }
    this.setValue("lineHeight", value);
  }

  /** Extra space after every letter in pixels, negative to bring letters together */
  public set letterSpacing(value: number | undefined) {
    if (value !== undefined) {
      assertValidNumber(value, "UITextStyle.letterSpacing");
    }
    this.setValue("letterSpacing", value);
  }

  /** Extra space added to every space and no-break space in pixels, negative to bring words together */
  public set wordSpacing(value: number | undefined) {
    if (value !== undefined) {
      assertValidNumber(value, "UITextStyle.wordSpacing");
    }
    this.setValue("wordSpacing", value);
  }

  /**
   * Outlines from the innermost to the outermost. Each one lies outside the previous one. An
   * empty list draws no outline, undefined takes the outlines of the fallback style.
   */
  public set strokes(value: readonly UITextStrokeConfig[] | undefined) {
    this.setValue("strokes", value === undefined ? undefined : resolveStrokes(value));
  }

  /**
   * Shadows and glows, the first one on top. An empty list draws no shadow, undefined takes the
   * shadows of the fallback style.
   */
  public set shadows(value: readonly UITextShadowConfig[] | undefined) {
    this.setValue("shadows", value === undefined ? undefined : resolveShadows(value));
  }

  /**
   * Takes every property from `primary`, then from `fallback`, then from the defaults. The
   * default line height follows the resolved font size.
   * @internal
   */
  public static resolve(primary?: UITextStyle, fallback?: UITextStyle): UIResolvedTextStyle {
    const resolved: UIResolvedTextStyle = { ...TEXT_STYLE_DEFAULTS };
    for (const key of TEXT_STYLE_KEYS) {
      assignDefined(resolved, key, primary?.values[key] ?? fallback?.values[key]);
    }
    if (primary?.values.lineHeight === undefined && fallback?.values.lineHeight === undefined) {
      resolved.lineHeight = resolved.fontSize * TEXT_STYLE_DEFAULT_LINE_HEIGHT;
    }
    return resolved;
  }

  /**
   * Calculates the padding a resolved style needs on every side for its outlines and shadows.
   * The outlines add up outside the glyphs, and a miter corner reaches out by its miter limit.
   * A shadow is cast by the outlined glyphs and spreads by its offset and about twice its blur
   * radius.
   * @returns Padding in pixels
   * @internal
   */
  public static calculatePadding(style: UIResolvedTextStyle): number {
    let outline = 0;
    for (let depth = 0; depth < style.strokes.length; depth++) {
      const { join, miterLimit } = style.strokes[depth];
      const width = UITextStyle.calculateOutlineWidth(style, depth);
      outline = Math.max(outline, join === "miter" ? width * Math.max(miterLimit, 1) : width);
    }

    let shadowSpread = 0;
    for (const shadow of style.shadows) {
      const offset = Math.max(Math.abs(shadow.offsetX), Math.abs(shadow.offsetY));
      shadowSpread = Math.max(shadowSpread, offset + shadow.blur * 2);
    }

    return Math.ceil(outline + shadowSpread);
  }

  /**
   * Calculates the width of the outlines of a resolved style up to a depth, inclusive
   * @param depth Index of the outermost outline counted
   * @returns Width outside the glyphs in pixels
   * @internal
   */
  public static calculateOutlineWidth(style: UIResolvedTextStyle, depth: number): number {
    let width = 0;
    for (let i = 0; i <= depth; i++) {
      width += style.strokes[i].thickness;
    }
    return width;
  }

  public setDefaults(): void {
    for (const key of TEXT_STYLE_KEYS) {
      this.setValue(key, TEXT_STYLE_DEFAULTS[key]);
    }
  }

  /** Sets all properties to undefined */
  public clear(): void {
    for (const key of TEXT_STYLE_KEYS) {
      this.setValue(key, undefined);
    }
  }

  public copy(value: UITextStyle): void {
    for (const key of TEXT_STYLE_KEYS) {
      this.setValue(key, value.values[key]);
    }
  }

  /**
   * Padding in pixels needed on every side for outlines and shadows. Properties left undefined
   * here are taken from `fallback` (usually the common style of the text), then from the
   * defaults.
   */
  public calculatePadding(fallback?: UITextStyle): number {
    return UITextStyle.calculatePadding(UITextStyle.resolve(this, fallback));
  }

  private setValue<K extends UITextStyleKey>(
    key: K,
    value: UIResolvedTextStyle[K] | undefined,
  ): void {
    if (this.values[key] !== value) {
      this.values[key] = value;
      this.versionInternal++;
    }
  }
}

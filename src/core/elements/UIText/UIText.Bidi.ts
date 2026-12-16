import type { UITextSpan } from "../../miscellaneous/text-span/UITextSpan.js";

/** Piece of text ordered by its directional class */
interface UIBidiItem {
  readonly bidiClass: number;
}

/** No strong directional character */
const BIDI_NEUTRAL = 0;
/** Resolves to left to right */
const BIDI_LTR = 1;
/** Resolves to right to left */
const BIDI_RTL = 2;

/** Hebrew, Arabic, Syriac, Thaana, NKo, Arabic Extended and presentation forms */
const RTL_PATTERN = /[\u0591-\u07FF\u0860-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
/** Latin, Greek, Cyrillic, Armenian, Indic, South East Asian, CJK, Hangul */
const LTR_PATTERN = /[A-Za-z\u00C0-\u058F\u0900-\u1FFF\u2C00-\uD7FF]/;
/** European digits, laid out left to right inside any paragraph */
const NUMBER_PATTERN = /[0-9]/;
const NUMBER_START_PATTERN = /^[0-9]/;
const NUMBER_END_PATTERN = /[0-9]$/;
/**
 * Currency, percent and other signs that belong to the number they touch, UAX#9 class ET, as the
 * source of a pattern
 */
export const NUMBER_SIGNS_SOURCE = "[\\p{Sc}#%\\u00B0\\u2030-\\u2034]+";
const NUMBER_SIGNS_PATTERN = new RegExp(`^${NUMBER_SIGNS_SOURCE}$`, "u");

/**
 * Detects the strong directional class of a text by a simplified UAX#9 P2, where the first
 * strong character wins.
 * @returns Directional class, neutral when no strong character is present
 */
function detectStrongClass(text: string): number {
  const rtlMatch = RTL_PATTERN.exec(text);
  const ltrMatch = LTR_PATTERN.exec(text);

  if (rtlMatch === null) {
    return ltrMatch === null ? BIDI_NEUTRAL : BIDI_LTR;
  }

  if (ltrMatch === null) {
    return BIDI_RTL;
  }

  return rtlMatch.index < ltrMatch.index ? BIDI_RTL : BIDI_LTR;
}

/**
 * Finds the directional class of the closest non neutral item.
 * @param items Items of a single run in logical order
 * @param step Search direction, 1 or -1
 * @param fallback Class returned when no strong item is found
 */
function findStrongNeighbourClass(
  items: readonly UIBidiItem[],
  index: number,
  step: number,
  fallback: number,
): number {
  for (let i = index; i >= 0 && i < items.length; i += step) {
    if (items[i].bidiClass !== BIDI_NEUTRAL) {
      return items[i].bidiClass;
    }
  }

  return fallback;
}

/**
 * Reverses a closed range of items in place.
 * @param from First index of the range
 * @param to Last index of the range
 */
function reverseRange(items: UIBidiItem[], from: number, to: number): void {
  while (from < to) {
    const buffer = items[from];
    items[from] = items[to];
    items[to] = buffer;
    from++;
    to--;
  }
}

/**
 * Detects the directional class used to order a chunk or a letter among its neighbours.
 * Digit only text is ordered left to right in both paragraph directions.
 */
export function detectBidiClass(text: string): number {
  const strongClass = detectStrongClass(text);

  if (strongClass !== BIDI_NEUTRAL) {
    return strongClass;
  }

  return NUMBER_PATTERN.test(text) ? BIDI_LTR : BIDI_NEUTRAL;
}

/**
 * Detects the directional classes of the parts of one word. Signs touching a number, such as
 * a percent sign, take its direction by UAX#9 W5, as they do where the word is drawn whole.
 * @param texts Parts in logical order
 */
export function detectBidiClasses(texts: readonly string[]): number[] {
  const classes = texts.map(detectBidiClass);
  const joinSigns = (index: number, neighbour: number, numberPattern: RegExp): void => {
    if (
      NUMBER_SIGNS_PATTERN.test(texts[index]) &&
      classes[neighbour] === BIDI_LTR &&
      (numberPattern.test(texts[neighbour]) || NUMBER_SIGNS_PATTERN.test(texts[neighbour]))
    ) {
      classes[index] = BIDI_LTR;
    }
  };

  for (let i = 1; i < texts.length; i++) {
    joinSigns(i, i - 1, NUMBER_END_PATTERN);
  }
  for (let i = texts.length - 2; i >= 0; i--) {
    joinSigns(i, i + 1, NUMBER_START_PATTERN);
  }
  return classes;
}

/**
 * Detects the paragraph direction of the content by a simplified UAX#9 P2/P3, where the first
 * strong character of the content wins.
 * @param textSpans Text spans in logical order
 * @returns Whether the paragraph reads right to left
 */
export function detectIsRTL(textSpans: UITextSpan[]): boolean {
  for (const textSpan of textSpans) {
    const strongClass = detectStrongClass(textSpan.text);

    if (strongClass !== BIDI_NEUTRAL) {
      return strongClass === BIDI_RTL;
    }
  }

  return false;
}

/**
 * Reorders the chunks of a line, or the pieces of a chunk, from logical order into visual left
 * to right order. Implements UAX#9 L2 at the granularity of the items with simplified neutral
 * resolution (N1/N2). Shaping and bidi inside a single item are handled by the canvas itself.
 * @param items Items of a single line or chunk in logical order
 * @param isRTL Whether the paragraph reads right to left
 * @returns Items in visual order, or the same array when reordering is not needed
 */
export function reorderVisually<T extends UIBidiItem>(items: T[], isRTL: boolean): T[] {
  if (!isRTL && !items.some((item) => item.bidiClass === BIDI_RTL)) {
    return items;
  }

  const baseClass = isRTL ? BIDI_RTL : BIDI_LTR;
  const levels: number[] = [];
  let maxLevel = 0;

  for (let i = 0; i < items.length; i++) {
    let bidiClass = items[i].bidiClass;

    if (bidiClass === BIDI_NEUTRAL) {
      const beforeClass = findStrongNeighbourClass(items, i - 1, -1, baseClass);
      const afterClass = findStrongNeighbourClass(items, i + 1, 1, baseClass);
      bidiClass = beforeClass === afterClass ? beforeClass : baseClass;
    }

    const level = bidiClass === BIDI_RTL ? 1 : isRTL ? 2 : 0;
    levels.push(level);
    maxLevel = Math.max(maxLevel, level);
  }

  const result = items.slice();

  for (let level = maxLevel; level >= 1; level--) {
    let start = -1;

    for (let i = 0; i <= levels.length; i++) {
      if (i < levels.length && levels[i] >= level) {
        if (start === -1) {
          start = i;
        }
      } else if (start !== -1) {
        reverseRange(result, start, i - 1);
        start = -1;
      }
    }
  }

  return result;
}

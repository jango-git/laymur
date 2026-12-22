import type { FerrsignView1 } from "ferrsign";
import { Ferrsign1 } from "ferrsign";

import type { UILayer } from "../../layers/UILayer/UILayer.js";
import { assertValidPositiveNumber, assertVisibleText } from "../../miscellaneous/asserts.js";
import type { UICanvasRenderingContext2D } from "../../miscellaneous/canvas.js";
import type { UIInsetsConfig } from "../../miscellaneous/insets/UIInsets.Internal.js";
import { UIInsets } from "../../miscellaneous/insets/UIInsets.js";
import type { UIContentAspectElement } from "../../miscellaneous/shared.js";
import { UITextSpan } from "../../miscellaneous/text-span/UITextSpan.js";
import { UITextStyle } from "../../miscellaneous/text-style/UITextStyle.js";
import { UICanvasElement } from "../UICanvasElement/UICanvasElement.js";
import type { UITextContent, UITextPlacement, UITextSize } from "./UIText.Interfaces.js";
import type { UITextDirection, UITextLineBox, UITextOptions } from "./UIText.Internal.js";
import {
  TEXT_DEFAULT_DIRECTION,
  TEXT_DEFAULT_LINE_BOX,
  TEXT_DEFAULT_MAX_LINE_WIDTH,
  TEXT_DEFAULT_RESERVED_LINE_BOX,
  TEXT_DEFAULT_RESIZE_MODE,
  UITextResizeMode,
} from "./UIText.Internal.js";
import { getMeasuringContext } from "./UIText.Measuring.js";
import type { UITextLayout } from "./UIText.Paragraph.js";
import { UITextParagraph } from "./UIText.Paragraph.js";
import { renderTextLines } from "./UIText.Rendering.js";

/** Smallest width and height of the element, kept by empty and whitespace-only text */
const TEXT_MIN_DIMENSION = 1;

/** Builds spans of the content. Spans without a style take the common one. */
function buildSpans(content: UITextContent): UITextSpan[] {
  const parts = Array.isArray(content) ? content : [content];
  return parts.map((part) => new UITextSpan(typeof part === "string" ? { text: part } : part));
}

/**
 * Text element. The text is laid out in pixels of its style, which are the content units of the
 * canvas it is drawn on.
 */
export class UIText extends UICanvasElement implements UIContentAspectElement {
  /** Default style applied to all text spans */
  public readonly commonStyle: UITextStyle;

  /** Size of the laid out text with its padding, in pixels of the style */
  protected contentWidth = TEXT_MIN_DIMENSION;
  protected contentHeight = TEXT_MIN_DIMENSION;

  private readonly paddingInternal: UIInsets;
  private autoPaddingInternal: boolean;
  /** Version of the padding as auto padding last set it. Any other version is a change by hand. */
  private autoPaddingVersion: number;

  private contentInternal: UITextSpan[] = [];
  private contentDirty = false;
  private appliedCommonStyleVersion = -1;
  /** Versions of the spans as of the last layout, in the order of the content */
  private readonly appliedSpanVersions: number[] = [];
  private appliedPaddingVersion = 0;

  private maxLineWidthInternal: number;
  private resizeModeInternal: UITextResizeMode;
  private directionInternal: UITextDirection;
  /** Undefined while the default applies, which depends on the reserve */
  private lineBoxInternal: UITextLineBox | undefined;
  private reserveInternal: readonly string[];

  /** Whether an option the size of the element depends on changed since the last layout */
  private boxDirty = true;
  /** Whether an option the texts are measured with changed since the last layout */
  private measuringDirty = true;

  private lastWidth = Number.NaN;
  private lastHeight = Number.NaN;

  private contentParagraph!: UITextParagraph;
  /** Texts the element is sized by, the samples of the reserve or the content */
  private boxParagraphs: readonly UITextParagraph[] = [];
  /** Size of the element in pixels of the style, not rounded */
  private boxSize: UITextSize = { width: TEXT_MIN_DIMENSION, height: TEXT_MIN_DIMENSION };
  /** Width the texts are broken into lines at, in pixels */
  private lineWidth = TEXT_DEFAULT_MAX_LINE_WIDTH;

  private textLayout: UITextLayout = { lines: [], size: { width: 0, height: 0 } };
  private placement: UITextPlacement = { scale: 1, x: 0, y: 0, width: 0 };
  private contentAspectInternal = 1;
  private readonly signalContentAspectChangedInternal = new Ferrsign1<number>();

  constructor(layer: UILayer, content: UITextContent, options: Partial<UITextOptions> = {}) {
    super(layer, "UIText.constructor", options);

    this.paddingInternal = new UIInsets(options.padding);
    this.autoPaddingInternal = options.padding === undefined;
    this.autoPaddingVersion = this.paddingInternal.version;
    this.commonStyle = new UITextStyle(options.commonStyle);
    this.maxLineWidthInternal = options.maxLineWidth ?? TEXT_DEFAULT_MAX_LINE_WIDTH;
    assertValidPositiveNumber(this.maxLineWidthInternal, "UIText.constructor.options.maxLineWidth");
    this.resizeModeInternal = options.resizeMode ?? TEXT_DEFAULT_RESIZE_MODE;
    this.directionInternal = options.direction ?? TEXT_DEFAULT_DIRECTION;
    this.lineBoxInternal = options.lineBox;
    this.reserveInternal = this.resolveReserve(
      options.reserve ?? [],
      "UIText.constructor.options.reserve",
    );

    this.content = content;

    this.layout(false);
  }

  /**
   * Text content as styled spans. Set as a string, a span config or an array of them. Text without
   * visible characters keeps the element at least 1 world unit wide and high.
   */
  public get content(): UITextSpan[] {
    return this.contentInternal;
  }

  /** Maximum line width before wrapping in pixels */
  public get maxLineWidth(): number {
    return this.maxLineWidthInternal;
  }

  /** Text padding in pixels of the style. Setting it turns auto padding off. */
  public get padding(): UIInsets {
    return this.paddingInternal;
  }

  /**
   * Whether the padding follows the outlines and shadows of the styles. On by default, off once
   * the padding is set by hand.
   */
  public get autoPadding(): boolean {
    return this.autoPaddingInternal && this.paddingInternal.version === this.autoPaddingVersion;
  }

  /** Controls how text adapts to element size */
  public get resizeMode(): UITextResizeMode {
    return this.resizeModeInternal;
  }

  /** Base direction used for bidirectional text reordering */
  public get direction(): UITextDirection {
    return this.directionInternal;
  }

  /** What sets the height of a line. The glyphs by default, the font when there is a reserve. */
  public get lineBox(): UITextLineBox {
    return (
      this.lineBoxInternal ??
      (this.hasReserve ? TEXT_DEFAULT_RESERVED_LINE_BOX : TEXT_DEFAULT_LINE_BOX)
    );
  }

  /**
   * Samples of the longest text the element is going to show, in the common style. The element is
   * as large as the largest of them and keeps its size when the content changes, so constraints
   * are not solved again. The content is aligned in that room by the `align` of its style and
   * centered vertically, and is scaled down when it does not fit. An empty list, the default,
   * sizes the element by its content.
   */
  public get reserve(): readonly string[] {
    return this.reserveInternal;
  }

  /**
   * Aspect of the text, or of its reserve, laid out at `maxLineWidth` with its padding. A `UIAspectConstraint`
   * created without an aspect follows it as the text changes.
   */
  public get contentAspect(): number {
    return this.contentAspectInternal;
  }

  /** Signal fired with the new aspect when the content aspect changes */
  public get signalContentAspectChanged(): FerrsignView1<number> {
    return this.signalContentAspectChangedInternal;
  }

  private get hasReserve(): boolean {
    return this.reserveInternal.length > 0;
  }

  public set content(value: UITextContent) {
    if (this.contentInternal !== value) {
      this.contentInternal = buildSpans(value);
      this.contentDirty = true;
    }
  }

  public set maxLineWidth(value: number) {
    assertValidPositiveNumber(value, "UIText.maxLineWidth");
    if (this.maxLineWidthInternal !== value) {
      this.maxLineWidthInternal = value;
      this.boxDirty = true;
    }
  }

  public set padding(value: UIInsetsConfig) {
    this.autoPaddingInternal = false;
    this.paddingInternal.set(value);
  }

  public set autoPadding(value: boolean) {
    if (this.autoPadding !== value) {
      this.autoPaddingInternal = value;
      if (value) {
        this.autoPaddingVersion = this.paddingInternal.version;
        this.updateAutoPadding();
      }
    }
  }

  public set resizeMode(value: UITextResizeMode) {
    if (this.resizeModeInternal !== value) {
      this.resizeModeInternal = value;
      this.boxDirty = true;
    }
  }

  public set direction(value: UITextDirection) {
    if (this.directionInternal !== value) {
      this.directionInternal = value;
      this.measuringDirty = true;
    }
  }

  public set lineBox(value: UITextLineBox) {
    if (this.lineBoxInternal !== value) {
      this.lineBoxInternal = value;
      this.measuringDirty = true;
    }
  }

  /** A sample or several. An empty list sizes the element by its content. */
  public set reserve(value: string | readonly string[]) {
    const samples = this.resolveReserve(value, "UIText.reserve");
    const current = this.reserveInternal;
    if (
      samples.length !== current.length ||
      samples.some((sample, index) => sample !== current[index])
    ) {
      this.reserveInternal = samples;
      this.measuringDirty = true;
    }
  }

  protected override updateContent(layoutChanged: boolean): boolean {
    return this.layout(layoutChanged);
  }

  protected override drawContent(context: UICanvasRenderingContext2D): void {
    renderTextLines(
      context,
      this.textLayout.lines,
      this.contentParagraph.isRTL,
      this.placement,
      this.frequentRedraw,
    );
  }

  /**
   * Brings the size of the element and the lines of the content up to date. With a reserve a
   * change of the content leaves the size alone.
   * @param layoutChanged Whether the solver changed the layout since the last call
   * @returns True when the text has to be drawn again
   */
  private layout(layoutChanged: boolean): boolean {
    const styleChanged = this.commonStyle.version !== this.appliedCommonStyleVersion;
    const contentChanged = this.contentChanged();
    const measuringChanged = this.measuringDirty || styleChanged;

    if (measuringChanged || contentChanged) {
      this.updateAutoPadding();
      this.contentParagraph = this.buildParagraph(this.contentInternal);
    }
    if (!this.hasReserve) {
      this.boxParagraphs = [this.contentParagraph];
    } else if (measuringChanged) {
      this.boxParagraphs = this.reserveInternal.map((sample) =>
        this.buildParagraph(buildSpans(sample)),
      );
    }

    const boxChanged =
      this.boxDirty ||
      measuringChanged ||
      (contentChanged && !this.hasReserve) ||
      this.paddingInternal.version !== this.appliedPaddingVersion ||
      (layoutChanged && this.elementResized());

    if (!boxChanged && !contentChanged) {
      return false;
    }

    if (boxChanged) {
      if (this.resizeModeInternal === UITextResizeMode.SCALE) {
        this.layoutScaleBox();
      } else {
        this.layoutBreakBox();
      }
      this.boxDirty = false;
      this.measuringDirty = false;
      this.appliedPaddingVersion = this.paddingInternal.version;
      this.lastWidth = Math.round(this.width);
      this.lastHeight = Math.round(this.height);
    }

    this.textLayout = this.contentParagraph.layout(this.lineWidth);
    this.placement = this.placeContent(this.textLayout.size);
    this.recordContent();
    return true;
  }

  /** Whether the solver gave the element another size, or another aspect in the scale mode */
  private elementResized(): boolean {
    const width = Math.round(this.width);
    const height = Math.round(this.height);
    return this.resizeModeInternal === UITextResizeMode.SCALE
      ? this.lastWidth / this.lastHeight !== width / height
      : this.lastWidth !== width || this.lastHeight !== height;
  }

  private layoutScaleBox(): void {
    const { width: desiredWidth, height: desiredHeight } = this.measureBox(
      this.maxLineWidthInternal,
    );
    this.updateContentAspect(desiredWidth / desiredHeight);

    this.width = desiredWidth;
    this.height = (desiredHeight / desiredWidth) * Math.round(this.width);
    this.width = (desiredWidth / desiredHeight) * Math.round(this.height);

    this.setBox(desiredWidth, desiredHeight, this.maxLineWidthInternal);
  }

  private layoutBreakBox(): void {
    const desiredSize = this.measureBox(this.maxLineWidthInternal);
    this.updateContentAspect(desiredSize.width / desiredSize.height);
    this.height = desiredSize.height;
    this.width = desiredSize.width;

    const lineWidth =
      Math.round(this.width) - this.paddingInternal.left - this.paddingInternal.right;
    const realSize = this.measureBox(lineWidth);
    this.height = realSize.height;
    this.width = realSize.width;

    this.setBox(this.width, this.height, lineWidth);
  }

  /**
   * Reports a new content aspect. Called before the element suggests its size, so constraints
   * following the aspect are updated by then.
   * @param aspect Aspect of the text laid out at `maxLineWidth`
   */
  private updateContentAspect(aspect: number): void {
    if (aspect !== this.contentAspectInternal) {
      this.contentAspectInternal = aspect;
      this.signalContentAspectChangedInternal.emit(aspect);
    }
  }

  /**
   * Keeps the result of a layout of the box.
   * @param width Width with the padding in pixels
   * @param height Height with the padding in pixels
   * @param lineWidth Width the texts are broken into lines at, in pixels
   */
  private setBox(width: number, height: number, lineWidth: number): void {
    this.boxSize = { width, height };
    this.lineWidth = lineWidth;
    this.contentWidth = Math.max(Math.round(width), TEXT_MIN_DIMENSION);
    this.contentHeight = Math.max(Math.round(height), TEXT_MIN_DIMENSION);
  }

  /**
   * Measures the box that fits every text the element is sized by.
   * @param lineWidth Width the texts are broken into lines at, in pixels
   * @returns Size with the padding, at least the minimum each way
   */
  private measureBox(lineWidth: number): UITextSize {
    const { left, right, top, bottom } = this.paddingInternal;
    const sizes = this.boxParagraphs.map((paragraph) => paragraph.layout(lineWidth).size);
    return {
      width: Math.max(...sizes.map(({ width }) => width + left + right), TEXT_MIN_DIMENSION),
      height: Math.max(...sizes.map(({ height }) => height + top + bottom), TEXT_MIN_DIMENSION),
    };
  }

  /**
   * Places the content in the box. Without a reserve the box is made for it. In a reserve it is
   * centered vertically and scaled down, with the padding its own styles need, until it fits.
   */
  private placeContent(size: UITextSize): UITextPlacement {
    let { left, right, top, bottom } = this.paddingInternal;
    if (!this.hasReserve) {
      return { scale: 1, x: left, y: top, width: size.width };
    }

    if (this.autoPadding) {
      left = right = top = bottom = this.calculateContentPadding();
    }
    const width = size.width + left + right;
    const height = size.height + top + bottom;
    const scale = Math.min(1, this.boxSize.width / width, this.boxSize.height / height);
    return {
      scale,
      x: left,
      y: top + (this.boxSize.height / scale - height) / 2,
      width: this.boxSize.width / scale - left - right,
    };
  }

  private updateAutoPadding(): void {
    if (!this.autoPadding) {
      this.autoPaddingInternal = false;
      return;
    }

    this.paddingInternal.setUnified(
      this.hasReserve ? this.commonStyle.calculatePadding() : this.calculateContentPadding(),
    );
    this.autoPaddingVersion = this.paddingInternal.version;
  }

  /** Padding the outlines and shadows of the content and of the common style need */
  private calculateContentPadding(): number {
    return this.contentInternal.reduce(
      (result, span) => Math.max(result, span.style.calculatePadding(this.commonStyle)),
      this.commonStyle.calculatePadding(),
    );
  }

  private buildParagraph(spans: UITextSpan[]): UITextParagraph {
    return new UITextParagraph(
      getMeasuringContext(),
      spans,
      this.commonStyle,
      this.directionInternal,
      this.lineBox,
    );
  }

  /** @throws In development builds, if a sample has no visible characters */
  private resolveReserve(value: string | readonly string[], subject: string): readonly string[] {
    const samples = typeof value === "string" ? [value] : [...value];
    for (const sample of samples) {
      assertVisibleText(sample, subject);
    }
    return Object.freeze(samples);
  }

  private contentChanged(): boolean {
    const spans = this.contentInternal;
    const appliedVersions = this.appliedSpanVersions;
    if (this.contentDirty || spans.length !== appliedVersions.length) {
      return true;
    }
    for (let i = 0; i < spans.length; i++) {
      if (spans[i].version !== appliedVersions[i]) {
        return true;
      }
    }
    return false;
  }

  private recordContent(): void {
    this.contentDirty = false;
    this.appliedCommonStyleVersion = this.commonStyle.version;
    this.appliedSpanVersions.length = 0;
    for (const span of this.contentInternal) {
      this.appliedSpanVersions.push(span.version);
    }
  }
}

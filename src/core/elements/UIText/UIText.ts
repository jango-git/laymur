import type { FerrsignView1 } from "ferrsign";
import { Ferrsign1 } from "ferrsign";

import type { UILayer } from "../../layers/UILayer/UILayer.js";
import { assertValidPositiveNumber } from "../../miscellaneous/asserts.js";
import type { UICanvasRenderingContext2D } from "../../miscellaneous/canvas.js";
import type { UIInsetsConfig } from "../../miscellaneous/insets/UIInsets.Internal.js";
import { UIInsets } from "../../miscellaneous/insets/UIInsets.js";
import type { UIContentAspectElement } from "../../miscellaneous/shared.js";
import { UITextSpan } from "../../miscellaneous/text-span/UITextSpan.js";
import { UITextStyle } from "../../miscellaneous/text-style/UITextStyle.js";
import { UICanvasElement } from "../UICanvasElement/UICanvasElement.js";
import { detectIsRTL } from "./UIText.Bidi.js";
import type { UITextChunk, UITextContent, UITextLine, UITextSize } from "./UIText.Interfaces.js";
import type { UITextLineBox, UITextOptions } from "./UIText.Internal.js";
import {
  TEXT_DEFAULT_DIRECTION,
  TEXT_DEFAULT_LINE_BOX,
  TEXT_DEFAULT_MAX_LINE_WIDTH,
  TEXT_DEFAULT_RESIZE_MODE,
  UITextDirection,
  UITextResizeMode,
} from "./UIText.Internal.js";
import { buildTextChunks, calculateTextContentParameters } from "./UIText.Measuring.js";
import { renderTextLines } from "./UIText.Rendering.js";

/** Smallest width and height of the element, kept by empty and whitespace-only text */
const TEXT_MIN_DIMENSION = 1;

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
  private maxLineWidthDirty = false;

  private resizeModeInternal: UITextResizeMode;
  private resizeModeDirty = false;

  private directionInternal: UITextDirection;
  private directionDirty = false;
  private isRTL = false;

  private lineBoxInternal: UITextLineBox;
  private lineBoxDirty = false;

  private lastWidth: number;
  private lastHeight: number;

  private textChunks: UITextChunk[] = [];
  private textLines: UITextLine[] = [];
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
    this.lineBoxInternal = options.lineBox ?? TEXT_DEFAULT_LINE_BOX;

    this.content = content;

    this.lastWidth = this.width;
    this.lastHeight = this.height;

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

  /** What sets the height of a line */
  public get lineBox(): UITextLineBox {
    return this.lineBoxInternal;
  }

  /**
   * Aspect of the text laid out at `maxLineWidth` with its padding. A `UIAspectConstraint`
   * created without an aspect follows it as the text changes.
   */
  public get contentAspect(): number {
    return this.contentAspectInternal;
  }

  /** Signal fired with the new aspect when the content aspect changes */
  public get signalContentAspectChanged(): FerrsignView1<number> {
    return this.signalContentAspectChangedInternal;
  }

  public set content(value: UITextContent) {
    if (this.contentInternal !== value) {
      if (typeof value === "string") {
        this.contentInternal = [new UITextSpan({ text: value, style: new UITextStyle() })];
      } else if (Array.isArray(value)) {
        this.contentInternal = value.map((span) =>
          typeof span === "string"
            ? new UITextSpan({ text: span, style: new UITextStyle() })
            : new UITextSpan({
                text: span.text,
                style: new UITextStyle(span.style),
              }),
        );
      } else {
        this.contentInternal = [
          new UITextSpan({
            text: value.text,
            style: new UITextStyle(value.style),
          }),
        ];
      }
      this.contentDirty = true;
    }
  }

  public set maxLineWidth(value: number) {
    assertValidPositiveNumber(value, "UIText.maxLineWidth");
    if (this.maxLineWidthInternal !== value) {
      this.maxLineWidthInternal = value;
      this.maxLineWidthDirty = true;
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
      this.resizeModeDirty = true;
    }
  }

  public set direction(value: UITextDirection) {
    if (this.directionInternal !== value) {
      this.directionInternal = value;
      this.directionDirty = true;
    }
  }

  public set lineBox(value: UITextLineBox) {
    if (this.lineBoxInternal !== value) {
      this.lineBoxInternal = value;
      this.lineBoxDirty = true;
    }
  }

  protected override updateContent(layoutChanged: boolean): boolean {
    return this.layout(layoutChanged);
  }

  protected override drawContent(context: UICanvasRenderingContext2D): void {
    renderTextLines(
      context,
      this.textLines,
      this.isRTL,
      this.paddingInternal.top,
      this.paddingInternal.left,
    );
  }

  /**
   * Lays the text out again when anything it depends on changed.
   * @param layoutChanged Whether the solver changed the layout since the last call
   * @returns True when the text was laid out again
   */
  private layout(layoutChanged: boolean): boolean {
    if (this.contentChanged()) {
      this.updateAutoPadding();
    }

    const laidOut =
      this.resizeModeInternal === UITextResizeMode.SCALE
        ? this.layoutScaleMode(layoutChanged)
        : this.layoutBreakMode(layoutChanged);

    if (laidOut) {
      this.resizeModeDirty = false;
      this.directionDirty = false;
      this.maxLineWidthDirty = false;
      this.lineBoxDirty = false;
      this.appliedPaddingVersion = this.paddingInternal.version;
      this.setDimensionsDirtyFalse();
      this.recordContent();
    }

    return laidOut;
  }

  private layoutScaleMode(layoutChanged: boolean): boolean {
    if (
      !this.resizeModeDirty &&
      !this.directionDirty &&
      !this.maxLineWidthDirty &&
      !this.lineBoxDirty &&
      this.paddingInternal.version === this.appliedPaddingVersion &&
      !(
        layoutChanged &&
        this.lastWidth / this.lastHeight !== Math.round(this.width) / Math.round(this.height)
      ) &&
      !this.contentChanged()
    ) {
      return false;
    }

    const textChunks = this.buildTextChunks();

    const { lines, size } = calculateTextContentParameters(
      textChunks,
      this.maxLineWidthInternal,
      this.isRTL,
    );

    const { width: desiredWidth, height: desiredHeight } = this.elementSize(size);
    this.updateContentAspect(desiredWidth / desiredHeight);

    this.width = desiredWidth;
    this.height = (desiredHeight / desiredWidth) * Math.round(this.width);
    this.width = (desiredWidth / desiredHeight) * Math.round(this.height);

    this.setContent(lines, desiredWidth, desiredHeight);
    return true;
  }

  private layoutBreakMode(layoutChanged: boolean): boolean {
    if (
      !this.resizeModeDirty &&
      !this.directionDirty &&
      !this.maxLineWidthDirty &&
      !this.lineBoxDirty &&
      this.paddingInternal.version === this.appliedPaddingVersion &&
      !(
        layoutChanged &&
        (this.lastWidth !== Math.round(this.width) || this.lastHeight !== Math.round(this.height))
      ) &&
      !this.contentChanged()
    ) {
      return false;
    }

    const textChunks = this.buildTextChunks();

    const { size: desiredTextSize } = calculateTextContentParameters(
      textChunks,
      this.maxLineWidthInternal,
      this.isRTL,
    );

    const desiredSize = this.elementSize(desiredTextSize);
    this.updateContentAspect(desiredSize.width / desiredSize.height);
    this.height = desiredSize.height;
    this.width = desiredSize.width;

    const { lines: realTextLines, size: realTextSize } = calculateTextContentParameters(
      textChunks,
      Math.round(this.width) - this.paddingInternal.left - this.paddingInternal.right,
      this.isRTL,
    );

    const realSize = this.elementSize(realTextSize);
    this.height = realSize.height;
    this.width = realSize.width;

    this.setContent(realTextLines, this.width, this.height);
    return true;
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
   * Keeps the result of a layout.
   * @param width Width of the content with its padding in pixels
   * @param height Height of the content with its padding in pixels
   */
  private setContent(lines: UITextLine[], width: number, height: number): void {
    this.textLines = lines;
    this.contentWidth = Math.max(Math.round(width), TEXT_MIN_DIMENSION);
    this.contentHeight = Math.max(Math.round(height), TEXT_MIN_DIMENSION);
  }

  /** The element size for a text size, with the padding added and at least the minimum each way */
  private elementSize(textSize: UITextSize): UITextSize {
    const { left, right, top, bottom } = this.paddingInternal;
    return {
      width: Math.max(textSize.width + left + right, TEXT_MIN_DIMENSION),
      height: Math.max(textSize.height + top + bottom, TEXT_MIN_DIMENSION),
    };
  }

  private updateAutoPadding(): void {
    if (!this.autoPadding) {
      this.autoPaddingInternal = false;
      return;
    }

    const padding = this.content.reduce(
      (result, span) => Math.max(result, span.style.calculatePadding(this.commonStyle)),
      this.commonStyle.calculatePadding(),
    );
    this.paddingInternal.setUnified(padding);
    this.autoPaddingVersion = this.paddingInternal.version;
  }

  private buildTextChunks(): UITextChunk[] {
    if (this.directionDirty || this.lineBoxDirty || this.contentChanged()) {
      this.isRTL =
        this.directionInternal === UITextDirection.AUTO
          ? detectIsRTL(this.contentInternal)
          : this.directionInternal === UITextDirection.RTL;

      this.textChunks = buildTextChunks(
        this.surface.context,
        this.contentInternal,
        this.commonStyle,
        this.isRTL,
        this.lineBoxInternal,
      );
    }

    return this.textChunks;
  }

  private setDimensionsDirtyFalse(): void {
    this.lastWidth = Math.round(this.width);
    this.lastHeight = Math.round(this.height);
  }

  private contentChanged(): boolean {
    const spans = this.contentInternal;
    const appliedVersions = this.appliedSpanVersions;
    if (
      this.contentDirty ||
      this.commonStyle.version !== this.appliedCommonStyleVersion ||
      spans.length !== appliedVersions.length
    ) {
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

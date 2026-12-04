import { UITextStyle } from "../text-style/UITextStyle.js";
import type { UITextSpanConfig } from "./UITextSpan.Internal.js";

/** Text span with associated style */
export class UITextSpan {
  private styleInternal: UITextStyle;
  private textInternal: string;
  private versionInternal = 0;
  private seenStyleVersion: number;

  constructor(config: UITextSpanConfig) {
    this.textInternal = config.text;
    this.styleInternal = new UITextStyle(config.style);
    this.seenStyleVersion = this.styleInternal.version;
  }

  public get text(): string {
    return this.textInternal;
  }

  public get style(): UITextStyle {
    return this.styleInternal;
  }

  /**
   * Grows with every change of the text, of the style and of its properties, to compare with a
   * value seen before
   */
  public get version(): number {
    const styleVersion = this.styleInternal.version;
    if (styleVersion !== this.seenStyleVersion) {
      this.seenStyleVersion = styleVersion;
      this.versionInternal++;
    }
    return this.versionInternal;
  }

  public set text(value: string) {
    if (value !== this.textInternal) {
      this.textInternal = value;
      this.versionInternal++;
    }
  }

  public set style(value: UITextStyle) {
    if (value !== this.styleInternal) {
      this.styleInternal = value;
      this.seenStyleVersion = value.version;
      this.versionInternal++;
    }
  }
}

import type { UITextStyleConfig } from "../text-style/UITextStyle.Internal.js";

export interface UITextSpanConfig {
  text: string;
  style?: Partial<UITextStyleConfig>;
}

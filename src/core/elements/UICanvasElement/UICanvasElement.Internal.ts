import type { UIColorConfig } from "../../miscellaneous/color/UIColor.Internal.js";
import type { UIElementOptions } from "../UIElement/UIElement.Internal.js";

export interface UICanvasElementOptions extends UIElementOptions {
  /** Multiplicative tint */
  color: UIColorConfig;
  /**
   * Set for content that changes every frame or nearly so, such as a running timer. The canvas is
   * then kept in main memory and drawn by the CPU, see `UICanvasElement.frequentRedraw`.
   */
  frequentRedraw: boolean;
}

export const CANVAS_ELEMENT_DEFAULT_FREQUENT_REDRAW = false;

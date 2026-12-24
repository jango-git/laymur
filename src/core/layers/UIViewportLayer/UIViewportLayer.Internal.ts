import type { UIInsetsConfig } from "../../miscellaneous/insets/UIInsets.Internal.js";
import type { UIResizePolicy } from "../../miscellaneous/resize-policy/UIResizePolicy.js";
import { UIResizePolicyNone } from "../../miscellaneous/resize-policy/UIResizePolicyNone.js";
import type { UIColorOutput } from "../../miscellaneous/UIColorOutput.js";
import type { UIViewport } from "../../miscellaneous/viewport/UIViewport.js";
import type { UILayerOptions } from "../UILayer/UILayer.Internal.js";

export interface UIViewportLayerOptions extends Omit<UILayerOptions, "width" | "height"> {
  /** Strategy for scaling the viewport size to the layer size */
  resizePolicy: UIResizePolicy;
  /**
   * Part of the page the layer covers, the whole window by default. A viewport passed here
   * belongs to the caller and is not destroyed with the layer.
   */
  viewport: UIViewport;
  /**
   * Color the layer writes, as three.js picks for the target by default. Choose
   * `UIColorOutput.SRGB` for a render target your code shows without conversion.
   */
  colorOutput: UIColorOutput;
  /** Whether the layer takes the pointer events of the page, see `UIViewportLayer.pageInput` */
  pageInput: boolean;
  /** Whether the safe area leaves out the cutouts, see `UIViewportLayer.avoidCutouts` */
  avoidCutouts: boolean;
  /** Initial least insets of the safe area, see `UIViewportLayer.minimumInsets` */
  minimumInsets: UIInsetsConfig;
}

export const VIEWPORT_LAYER_DEFAULT_RESIZE_POLICY = new UIResizePolicyNone();
export const VIEWPORT_LAYER_DEFAULT_AVOID_CUTOUTS = false;

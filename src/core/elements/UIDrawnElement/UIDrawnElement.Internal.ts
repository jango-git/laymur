import type { UIMicroConfig } from "../../miscellaneous/micro/UIMicro.Internal.js";
import type { UIDummyOptions } from "../UIDummy/UIDummy.Internal.js";

export interface UIDrawnElementOptions extends UIDummyOptions {
  /** Initial micro transform, a transform that does not affect constraints */
  micro: Partial<UIMicroConfig>;
}

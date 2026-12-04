/** Visibility and interactivity state */
export enum UIMode {
  /** Not rendered, no input */
  HIDDEN = 0,
  /** Rendered, no input */
  VISIBLE = 1,
  /** Rendered, receives input, blocks input to elements behind */
  INTERACTIVE = 2,
  /** Rendered, receives input, passes input to elements behind */
  INTERACTIVE_TRANSPARENT = 3,
}

/** True for INTERACTIVE and INTERACTIVE_TRANSPARENT */
export function isUIModeInteractive(mode: UIMode): boolean {
  return mode === UIMode.INTERACTIVE || mode === UIMode.INTERACTIVE_TRANSPARENT;
}

export function isUIModeVisible(mode: UIMode): boolean {
  return mode !== UIMode.HIDDEN;
}

/**
 * Insets as one number for every side, as [horizontal, vertical], as [left, right, top, bottom]
 * or as named fields
 */
export type UIInsetsConfig =
  | { horizontal: number; vertical: number }
  | { left: number; right: number; top: number; bottom: number }
  | [number, number, number, number]
  | [number, number]
  | number;

export const INSETS_DEFAULT_VALUE = 0;

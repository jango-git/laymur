/** Draw and input order of the elements of a layer */
export interface UIOrderWrapperView {
  /** Bumped by every change to the order, to compare with a value seen before */
  readonly version: number;
  /** Depth of the top entry, 0 for none */
  readonly maxDepth: number;
  createEntry(zIndex: number): number;
  destroyEntry(handler: number): void;
  getZIndex(handler: number): number;
  setZIndex(handler: number, zIndex: number): void;
  /** Unique depth of the entry, its rank in the order, higher on top */
  getDepth(handler: number): number;
}

export interface UIOrderWrapperEntry {
  handler: number;
  /** Order requested by the user. Equal values keep the order of creation. */
  zIndex: number;
  /** Unique position in the sorted order */
  depth: number;
}

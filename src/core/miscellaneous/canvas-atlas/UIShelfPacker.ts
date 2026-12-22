/** Rectangle in pixels, y down from the top edge */
export interface UIPackedRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface UIShelfGap {
  x: number;
  width: number;
}

/** Horizontal strip of the area. One without rectangles is a single gap across the area. */
interface UIShelf {
  y: number;
  height: number;
  /** Rectangles on the shelf */
  count: number;
  /** Free spans from left to right, no two touching */
  gaps: UIShelfGap[];
}

/** Heights of shelves are multiples of this, so rectangles of close heights replace each other */
const SHELF_HEIGHT_STEP = 4;
/** Lowest part of a shelf a rectangle fills in height, unless no other place is left */
const SHELF_MIN_FILL = 0.7;

/**
 * Packs rectangles into an area on shelves, strips as high as their first rectangle. The shelves
 * cover the whole area, and neighboring empty ones are joined, so freed room is used again.
 * @internal
 */
export class UIShelfPacker {
  private readonly shelves: UIShelf[];

  constructor(
    private readonly width: number,
    height: number,
  ) {
    this.shelves = [this.createShelf(0, height)];
  }

  public get empty(): boolean {
    return this.shelves.every(({ count }) => count === 0);
  }

  /** @returns Place of the rectangle, null if there is no room */
  public insert(width: number, height: number): UIPackedRect | null {
    const shelf =
      this.findShelf(width, height, SHELF_MIN_FILL) ??
      this.openShelf(width, height) ??
      this.findShelf(width, height, 0);
    if (shelf === null) {
      return null;
    }

    const gapIndex = shelf.gaps.findIndex((gap) => gap.width >= width);
    const gap = shelf.gaps[gapIndex];
    const { x } = gap;
    if (gap.width === width) {
      shelf.gaps.splice(gapIndex, 1);
    } else {
      gap.x += width;
      gap.width -= width;
    }
    shelf.count++;
    return { x, y: shelf.y, width, height };
  }

  /** @param rect Rectangle given by {@link insert} and not removed yet */
  public remove({ x, y, width }: UIPackedRect): void {
    const index = this.shelves.findIndex((shelf) => shelf.y === y);
    const shelf = this.shelves[index];
    shelf.count--;
    if (shelf.count === 0) {
      this.clearShelf(index);
      return;
    }

    const next = shelf.gaps.findIndex((gap) => gap.x > x);
    const gapIndex = next < 0 ? shelf.gaps.length : next;
    shelf.gaps.splice(gapIndex, 0, { x, width });
    this.joinGaps(shelf, gapIndex);
    this.joinGaps(shelf, gapIndex - 1);
  }

  private createShelf(y: number, height: number): UIShelf {
    return { y, height, count: 0, gaps: [{ x: 0, width: this.width }] };
  }

  /** Finds the lowest shelf in use that has room and is filled to the given part of its height */
  private findShelf(width: number, height: number, minFill: number): UIShelf | null {
    let best: UIShelf | null = null;
    for (const shelf of this.shelves) {
      if (
        shelf.count > 0 &&
        height <= shelf.height &&
        height >= shelf.height * minFill &&
        (best === null || shelf.height < best.height) &&
        shelf.gaps.some((gap) => gap.width >= width)
      ) {
        best = shelf;
      }
    }
    return best;
  }

  /** Cuts a shelf off the lowest empty one that is high enough */
  private openShelf(width: number, height: number): UIShelf | null {
    if (width > this.width) {
      return null;
    }
    let bestIndex = -1;
    for (let i = 0; i < this.shelves.length; i++) {
      const shelf = this.shelves[i];
      if (
        shelf.count === 0 &&
        height <= shelf.height &&
        (bestIndex < 0 || shelf.height < this.shelves[bestIndex].height)
      ) {
        bestIndex = i;
      }
    }
    if (bestIndex < 0) {
      return null;
    }

    const shelf = this.shelves[bestIndex];
    const usedHeight = Math.min(
      Math.ceil(height / SHELF_HEIGHT_STEP) * SHELF_HEIGHT_STEP,
      shelf.height,
    );
    if (usedHeight < shelf.height) {
      const rest = this.createShelf(shelf.y + usedHeight, shelf.height - usedHeight);
      this.shelves.splice(bestIndex + 1, 0, rest);
      shelf.height = usedHeight;
    }
    return shelf;
  }

  /** Empties a shelf and joins it with the empty shelves next to it */
  private clearShelf(index: number): void {
    let first = index;
    let last = index;
    if (index > 0 && this.shelves[index - 1].count === 0) {
      first--;
    }
    if (index < this.shelves.length - 1 && this.shelves[index + 1].count === 0) {
      last++;
    }
    const { y } = this.shelves[first];
    const bottom = this.shelves[last].y + this.shelves[last].height;
    this.shelves.splice(first, last - first + 1, this.createShelf(y, bottom - y));
  }

  /** Joins a gap with the next one if they touch */
  private joinGaps({ gaps }: UIShelf, index: number): void {
    if (index < 0 || index >= gaps.length - 1) {
      return;
    }
    const gap = gaps[index];
    const next = gaps[index + 1];
    if (gap.x + gap.width === next.x) {
      gap.width += next.width;
      gaps.splice(index + 1, 1);
    }
  }
}

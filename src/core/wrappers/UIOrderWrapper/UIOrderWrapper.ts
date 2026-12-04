import type { UIOrderWrapperEntry, UIOrderWrapperView } from "./UIOrderWrapper.Internal.js";

/** Largest depth an entry gets, within the depth range of the layer camera */
const MAX_DEPTH = 1024;

/**
 * Orders the elements of a layer by zIndex, then by creation. The depth of an entry is its rank
 * in that order. The scene draws by it, and input goes from the top down by it.
 */
export class UIOrderWrapper implements UIOrderWrapperView {
  private versionInternal = 0;
  private dirty = false;
  private readonly entries: UIOrderWrapperEntry[] = [];
  private readonly handlerToEntry = new Map<number, UIOrderWrapperEntry>();
  private lastHandler = 0;

  public get version(): number {
    return this.versionInternal;
  }

  public get maxDepth(): number {
    this.ensureSorted();
    return this.entries.length === 0 ? 0 : this.entries[this.entries.length - 1].depth;
  }

  public createEntry(zIndex: number): number {
    const handler = this.lastHandler++;
    const entry: UIOrderWrapperEntry = { handler, zIndex, depth: 0 };
    this.entries.push(entry);
    this.handlerToEntry.set(handler, entry);
    this.markChanged();
    return handler;
  }

  public destroyEntry(handler: number): void {
    const entry = this.resolveEntry(handler, "UIOrderWrapper.destroyEntry");
    this.entries.splice(this.entries.indexOf(entry), 1);
    this.handlerToEntry.delete(handler);
    this.markChanged();
  }

  public getZIndex(handler: number): number {
    return this.resolveEntry(handler, "UIOrderWrapper.getZIndex").zIndex;
  }

  public setZIndex(handler: number, zIndex: number): void {
    const entry = this.resolveEntry(handler, "UIOrderWrapper.setZIndex");
    if (entry.zIndex !== zIndex) {
      entry.zIndex = zIndex;
      this.markChanged();
    }
  }

  public getDepth(handler: number): number {
    const entry = this.resolveEntry(handler, "UIOrderWrapper.getDepth");
    this.ensureSorted();
    return entry.depth;
  }

  /**
   * Compares two entries by order, bottom first
   * @internal
   */
  public compare(a: number, b: number): number {
    return this.getDepth(a) - this.getDepth(b);
  }

  private markChanged(): void {
    this.dirty = true;
    this.versionInternal++;
  }

  private ensureSorted(): void {
    if (!this.dirty) {
      return;
    }
    this.entries.sort((a, b) => a.zIndex - b.zIndex || a.handler - b.handler);
    const count = this.entries.length;
    const step = count < MAX_DEPTH ? 1 : MAX_DEPTH / count;
    for (let index = 0; index < count; index++) {
      this.entries[index].depth = index * step;
    }
    this.dirty = false;
  }

  private resolveEntry(handler: number, subject: string): UIOrderWrapperEntry {
    const entry = this.handlerToEntry.get(handler);
    if (entry === undefined) {
      throw new Error(
        `${subject}.handler: handler ${handler} not found; its element may be destroyed`,
      );
    }
    return entry;
  }
}

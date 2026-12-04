/**
 * Pointers a layer cancelled while pressed. Such a press stays cancelled until it ends, since its
 * moves would bring it back over the elements while its release is not reported.
 * @internal
 */
export class UIAbandonedPointers {
  private readonly identifiers = new Set<number>();

  /** Marks a pointer the layer cancelled */
  public abandon(identifier: number): void {
    this.identifiers.add(identifier);
  }

  /** A new press of the pointer ends its cancelled one */
  public acceptPress(identifier: number): void {
    this.identifiers.delete(identifier);
  }

  /**
   * @param pressed Whether a button is held. A move with no button down means the press ended
   *   unseen, as when released outside the window
   * @returns Whether the move is passed on
   */
  public acceptMove(identifier: number, pressed: boolean): boolean {
    if (!this.identifiers.has(identifier)) {
      return true;
    }
    if (pressed) {
      return false;
    }
    this.identifiers.delete(identifier);
    return true;
  }

  /**
   * Release or cancel of a pointer, which ends its press
   * @returns Whether it is passed on
   */
  public acceptEnd(identifier: number): boolean {
    return !this.identifiers.delete(identifier);
  }

  /** Forgets every cancelled pointer */
  public clear(): void {
    this.identifiers.clear();
  }
}

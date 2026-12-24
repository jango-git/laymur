import { vi } from "vitest";

/** Sides covered by the cutouts of the device, in CSS pixels */
interface Cutouts {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const NO_CUTOUTS: Cutouts = { left: 0, right: 0, top: 0, bottom: 0 };

const windowStub = window as unknown as { innerWidth: number; innerHeight: number };

export function resizeWindow(width: number, height: number): void {
  windowStub.innerWidth = width;
  windowStub.innerHeight = height;
  window.dispatchEvent(new Event("resize"));
}

/** Page element with a box set by the test */
export class ElementStub {
  constructor(
    public left: number,
    public top: number,
    public width: number,
    public height: number,
  ) {}

  public getBoundingClientRect(): object {
    const { left, top, width, height } = this;
    return { left, top, width, height, right: left + width, bottom: top + height };
  }
}

/**
 * Page of a device with cutouts, in place of the stubs of the test setup. Elements it creates
 * have the size their style takes from the safe area variables, as in a browser, and resize
 * observers fire when told to.
 */
export class PageStub {
  /** Elements on the page */
  public readonly elements = new Set<object>();
  private readonly observers = new Map<object, () => void>();
  private cutouts = NO_CUTOUTS;

  constructor() {
    const { elements, observers } = this;
    const readSize = (style: string, dimension: string): number => {
      const side = new RegExp(`${dimension}:env\\(safe-area-inset-(\\w+)`).exec(style)?.[1];
      return this.cutouts[side as keyof Cutouts];
    };
    vi.stubGlobal(
      "document",
      Object.assign(new EventTarget(), {
        visibilityState: "visible",
        documentElement: { appendChild: (element: object) => elements.add(element) },
        createElement: () => {
          const style = { cssText: "" };
          const element = {
            style,
            getBoundingClientRect: () => ({
              width: readSize(style.cssText, "width"),
              height: readSize(style.cssText, "height"),
            }),
            remove: () => elements.delete(element),
          };
          return element;
        },
      }),
    );
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly callback: () => void) {}

        public observe(): void {
          observers.set(this, this.callback);
        }

        public disconnect(): void {
          observers.delete(this);
        }
      },
    );
  }

  /** Sets the cutouts without a report to the page yet. Sides left out are 0. */
  public setCutouts(cutouts: Partial<Cutouts>): void {
    this.cutouts = { ...NO_CUTOUTS, ...cutouts };
  }

  /** Fires the resize observers, in the order of their creation */
  public reportSizes(): void {
    for (const callback of [...this.observers.values()]) {
      callback();
    }
  }

  /** Whether anything still observes the page */
  public get observed(): boolean {
    return this.observers.size > 0;
  }

  public restore(): void {
    vi.unstubAllGlobals();
  }
}

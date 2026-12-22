/**
 * Headless node has no DOM. The stubs below give the library what it reaches for outside WebGL:
 * a window and a document to listen on, and canvases whose 2D context draws nothing and measures
 * text in a monospace font. A WebGL context is never available, so capability probes take their
 * fallback path.
 */

/** Width of one character, in font sizes */
export const CHARACTER_WIDTH = 0.5;
/** Ascent of the font, in font sizes */
export const FONT_ASCENT = 0.8;
/** Descent of the font, in font sizes */
export const FONT_DESCENT = 0.2;

function readFontSize(font: string): number {
  const match = /(\d+(?:\.\d+)?)px/.exec(font);
  return match === null ? 10 : Number(match[1]);
}

class Context2DStub {
  public font = "10px sans-serif";

  constructor(public readonly canvas: CanvasStub) {}

  public measureText(text: string): TextMetrics {
    const size = readFontSize(this.font);
    const width = [...text].length * size * CHARACTER_WIDTH;
    return {
      width,
      actualBoundingBoxAscent: size * FONT_ASCENT,
      actualBoundingBoxDescent: size * FONT_DESCENT,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: width,
      fontBoundingBoxAscent: size * FONT_ASCENT,
      fontBoundingBoxDescent: size * FONT_DESCENT,
    } as TextMetrics;
  }
}

function createContext2D(canvas: CanvasStub): Context2DStub {
  return new Proxy(new Context2DStub(canvas), {
    get: (target, key, receiver): unknown =>
      key in target ? Reflect.get(target, key, receiver) : (): undefined => undefined,
  });
}

class CanvasStub {
  public width = 300;
  public height = 150;
  /** Settings the 2D context was created with */
  public settings: CanvasRenderingContext2DSettings | undefined;
  private context: Context2DStub | null = null;

  public getContext(
    type: string,
    settings?: CanvasRenderingContext2DSettings,
  ): Context2DStub | null {
    if (type !== "2d") {
      return null;
    }
    if (this.context === null) {
      this.context = createContext2D(this);
      this.settings = settings;
    }
    return this.context;
  }
}

const globals = globalThis as unknown as Record<string, unknown>;

globals.window ??= Object.assign(new EventTarget(), { innerWidth: 800, innerHeight: 600 });
globals.document ??= Object.assign(new EventTarget(), {
  visibilityState: "visible",
  createElement: (): CanvasStub => new CanvasStub(),
});

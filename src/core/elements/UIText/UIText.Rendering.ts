import type { UICanvasRenderingContext2D } from "../../miscellaneous/canvas.js";
import { createCanvas, getCanvas2DContext } from "../../miscellaneous/canvas.js";
import type { UIPaintBox } from "../../miscellaneous/paint/UIPaint.Internal.js";
import { toCanvasPaint } from "../../miscellaneous/paint/UIPaint.js";
import type {
  UITextAlign,
  UITextShadow,
} from "../../miscellaneous/text-style/UITextStyle.Internal.js";
import {
  TEXT_STYLE_DEFAULT_ALIGN,
  UITextPaintBox,
} from "../../miscellaneous/text-style/UITextStyle.Internal.js";
import { UITextStyle } from "../../miscellaneous/text-style/UITextStyle.js";
import { reorderVisually } from "./UIText.Bidi.js";
import { applyFontStyle } from "./UIText.Font.js";
import type { UITextChunk, UITextLine, UITextPlacement } from "./UIText.Interfaces.js";
import { calculateTextSize } from "./UIText.Measuring.js";

/** Color the silhouette casting a shadow is drawn with. The shadow takes only its alpha. */
const SILHOUETTE_COLOR = "#000000";

/**
 * Contexts of the canvases the silhouettes are drawn on, by `frequentRedraw` of the text, so both
 * canvases of a shadow are in the same memory. Shared by all texts, created on first use and
 * shrunk after.
 */
const silhouetteContexts = new Map<boolean, UICanvasRenderingContext2D>();

/** Chunk with the place it is drawn at */
interface UIPlacedChunk {
  chunk: UITextChunk;
  /** Left edge of the advance, in pixels */
  x: number;
  /** Baseline, in pixels */
  y: number;
  /** Box gradients of the chunk are laid over */
  paintBox: UIPaintBox;
}

/** Resolves logical alignment into a physical one */
function resolveAlign(align: UITextAlign, isRTL: boolean): "left" | "center" | "right" {
  if (align === "start") {
    return isRTL ? "right" : "left";
  }

  if (align === "end") {
    return isRTL ? "left" : "right";
  }

  return align;
}

/**
 * Places the visible chunks of the lines. Chunks are laid out left to right after visual
 * reordering, so x stays the left edge.
 * @param placement Box the lines are aligned in
 * @returns Chunks with visible glyphs and their places
 */
function placeChunks(
  lines: UITextLine[],
  isRTL: boolean,
  placement: UITextPlacement,
): UIPlacedChunk[] {
  const lineLefts = lines.map((line) => {
    const firstAlign = line.chunks[0]?.style.align ?? TEXT_STYLE_DEFAULT_ALIGN;
    const isUniformAlign = line.chunks.every((c) => c.style.align === firstAlign);
    const lineAlign = resolveAlign(isUniformAlign ? firstAlign : TEXT_STYLE_DEFAULT_ALIGN, isRTL);

    const room = placement.width - line.width;
    return placement.x + (lineAlign === "center" ? room / 2 : lineAlign === "right" ? room : 0);
  });

  const textLeft = Math.min(...lineLefts);
  const textBox: UIPaintBox = {
    x: textLeft,
    y: placement.y,
    width: Math.max(...lines.map((line, i) => lineLefts[i] + line.width)) - textLeft,
    height: calculateTextSize(lines).height,
  };

  const placed: UIPlacedChunk[] = [];
  let currentY = placement.y;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    currentY += i === 0 ? line.baseline : line.lineHeight;

    const lineBox: UIPaintBox = {
      x: lineLefts[i],
      y: currentY - line.baseline,
      width: line.width,
      height: line.height,
    };

    let currentX = lineLefts[i] + line.overhangLeft;

    for (const chunk of reorderVisually(line.chunks, isRTL)) {
      if (chunk.text.trim() !== "") {
        placed.push({
          chunk,
          x: currentX,
          y: currentY,
          paintBox: chunk.style.paintBox === UITextPaintBox.TEXT ? textBox : lineBox,
        });
      }
      currentX += chunk.metrics.width;
    }
  }

  return placed;
}

/** Fills or outlines the pieces of a chunk with the font `applyFontStyle` set */
function drawChunk(
  context: UICanvasRenderingContext2D,
  operation: "fillText" | "strokeText",
  { chunk, x, y }: UIPlacedChunk,
): void {
  for (const piece of chunk.pieces) {
    context[operation](piece.text, x + piece.x, y);
  }
}

/**
 * Gives the shared silhouette canvas, cleared and sized like the target, with its transform.
 * @param target Canvas context the shadows are drawn on
 * @param frequentRedraw Whether the target is kept in main memory
 * @throws If the browser gives no 2D context
 */
function prepareSilhouette(
  target: UICanvasRenderingContext2D,
  frequentRedraw: boolean,
): UICanvasRenderingContext2D {
  const { width, height } = target.canvas;
  let silhouetteContext = silhouetteContexts.get(frequentRedraw);
  if (silhouetteContext === undefined) {
    const context = getCanvas2DContext(createCanvas(width, height), frequentRedraw);
    if (!context) {
      throw new Error("UIText.renderTextLines: failed to create canvas context for shadows");
    }
    silhouetteContext = context;
    silhouetteContexts.set(frequentRedraw, context);
  } else if (
    silhouetteContext.canvas.width !== width ||
    silhouetteContext.canvas.height !== height
  ) {
    silhouetteContext.canvas.width = width;
    silhouetteContext.canvas.height = height;
  }
  silhouetteContext.setTransform(1, 0, 0, 1, 0, 0);
  silhouetteContext.clearRect(0, 0, width, height);
  silhouetteContext.setTransform(target.getTransform());
  silhouetteContext.fillStyle = SILHOUETTE_COLOR;
  silhouetteContext.strokeStyle = SILHOUETTE_COLOR;
  return silhouetteContext;
}

/** Draws the outlined glyphs of chunks in one color, as one shape */
function drawSilhouette(context: UICanvasRenderingContext2D, chunks: UIPlacedChunk[]): void {
  for (const item of chunks) {
    const { chunk } = item;
    applyFontStyle(context, chunk.style);
    const strokeCount = chunk.style.strokes.length;
    if (strokeCount > 0) {
      const outermost = chunk.style.strokes[strokeCount - 1];
      context.lineWidth = UITextStyle.calculateOutlineWidth(chunk.style, strokeCount - 1) * 2;
      context.lineJoin = outermost.join;
      context.miterLimit = outermost.miterLimit;
      drawChunk(context, "strokeText", item);
    }
    drawChunk(context, "fillText", item);
  }
}

/**
 * Draws the shadows. A shadow is cast by one silhouette of all the outlined glyphs that have it,
 * so overlapping glyphs, outlines and neighbouring spans cast it once. The silhouette is drawn
 * one canvas width to the left of the target and the shadow offset brings the shadow back, so
 * only the shadow lands. Shadow offsets and blur ignore the canvas transform and are scaled by
 * hand. The shared silhouette canvas is shrunk afterwards, since a canvas keeps its memory while
 * it is large.
 */
function drawShadows(
  context: UICanvasRenderingContext2D,
  placed: UIPlacedChunk[],
  frequentRedraw: boolean,
): void {
  let depthCount = 0;
  for (const { chunk } of placed) {
    depthCount = Math.max(depthCount, chunk.style.shadows.length);
  }
  if (depthCount === 0) {
    return;
  }

  const { a: scaleX, d: scaleY } = context.getTransform();
  const { width, height } = context.canvas;

  for (let depth = depthCount - 1; depth >= 0; depth--) {
    const groups = new Map<string, { shadow: UITextShadow; chunks: UIPlacedChunk[] }>();
    for (const item of placed) {
      const shadow = item.chunk.style.shadows[depth] as UITextShadow | undefined;
      if (shadow === undefined) {
        continue;
      }
      const key = `${shadow.color}|${shadow.offsetX}|${shadow.offsetY}|${shadow.blur}`;
      const group = groups.get(key);
      if (group === undefined) {
        groups.set(key, { shadow, chunks: [item] });
      } else {
        group.chunks.push(item);
      }
    }

    for (const { shadow, chunks } of groups.values()) {
      const silhouette = prepareSilhouette(context, frequentRedraw);
      drawSilhouette(silhouette, chunks);

      context.save();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.shadowColor = shadow.color;
      context.shadowOffsetX = width + shadow.offsetX * scaleX;
      context.shadowOffsetY = shadow.offsetY * scaleY;
      context.shadowBlur = (shadow.blur * (scaleX + scaleY)) / 2;
      context.drawImage(silhouette.canvas, -width, 0, width, height);
      context.restore();
    }
  }

  const silhouetteCanvas = silhouetteContexts.get(frequentRedraw)?.canvas;
  if (silhouetteCanvas !== undefined) {
    silhouetteCanvas.width = 1;
    silhouetteCanvas.height = 1;
  }
}

/**
 * Draws the outlines, the outermost of every chunk first, so an inner outline of one chunk is
 * never covered by an outer outline of its neighbour. A stroke is centered on its path, so it is
 * twice as wide as the outlines it reaches across.
 */
function drawStrokes(context: UICanvasRenderingContext2D, placed: UIPlacedChunk[]): void {
  let depthCount = 0;
  for (const { chunk } of placed) {
    depthCount = Math.max(depthCount, chunk.style.strokes.length);
  }

  for (let depth = depthCount - 1; depth >= 0; depth--) {
    for (const item of placed) {
      const { chunk, paintBox } = item;
      if (depth >= chunk.style.strokes.length) {
        continue;
      }
      const stroke = chunk.style.strokes[depth];
      const width = UITextStyle.calculateOutlineWidth(chunk.style, depth);
      if (width <= 0) {
        continue;
      }

      applyFontStyle(context, chunk.style);
      context.strokeStyle = toCanvasPaint(context, stroke.paint, paintBox);
      context.lineWidth = width * 2;
      context.lineJoin = stroke.join;
      context.miterLimit = stroke.miterLimit;
      drawChunk(context, "strokeText", item);
    }
  }
}

function drawFills(context: UICanvasRenderingContext2D, placed: UIPlacedChunk[]): void {
  for (const item of placed) {
    applyFontStyle(context, item.chunk.style);
    context.fillStyle = toCanvasPaint(context, item.chunk.style.color, item.paintBox);
    drawChunk(context, "fillText", item);
  }
}

/**
 * Draws text lines on a cleared canvas whose transform maps text pixels onto it. Shadows of all
 * chunks go first, then outlines from the outermost, then the glyphs, so the layers of one span
 * never cover those of another.
 * @param frequentRedraw Whether the canvas is kept in main memory
 */
export function renderTextLines(
  context: UICanvasRenderingContext2D,
  lines: UITextLine[],
  isRTL: boolean,
  placement: UITextPlacement,
  frequentRedraw: boolean,
): void {
  context.scale(placement.scale, placement.scale);
  context.direction = isRTL ? "rtl" : "ltr";
  context.textAlign = "left";

  const placed = placeChunks(lines, isRTL, placement);
  drawShadows(context, placed, frequentRedraw);
  drawStrokes(context, placed);
  drawFills(context, placed);
}

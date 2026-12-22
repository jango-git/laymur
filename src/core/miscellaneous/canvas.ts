import {
  CanvasTexture,
  ClampToEdgeWrapping,
  LinearFilter,
  NoColorSpace,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
  UVMapping,
} from "three";

import { checkOffscreenCanvasSupport, checkSRGBSupport } from "./webglCapabilities.js";

/** Canvas type that works both in main thread and workers */
export type UICanvas = HTMLCanvasElement | OffscreenCanvas;

export type UICanvasRenderingContext2D =
  CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function createCanvas(width: number, height: number): UICanvas {
  if (checkOffscreenCanvasSupport()) {
    return new OffscreenCanvas(width, height);
  }
  const canvasElement = document.createElement("canvas");
  canvasElement.width = width;
  canvasElement.height = height;
  return canvasElement;
}

/**
 * Gives the 2D context of a canvas.
 * @param frequentRedraw Whether to keep the canvas in main memory, so its pixels are read without
 * waiting for the GPU. Only the first call for a canvas counts. Browsers without
 * `willReadFrequently` ignore it.
 * @param subject Name of the caller, used in errors
 * @throws If the browser gives no 2D context
 */
export function getCanvas2DContext(
  canvas: UICanvas,
  frequentRedraw: boolean,
  subject: string,
): UICanvasRenderingContext2D {
  const settings: CanvasRenderingContext2DSettings = { willReadFrequently: frequentRedraw };
  /*
   * Each branch calls getContext on a concrete type. On the union, TypeScript picks the overload
   * by the order it checks types in and may return the generic RenderingContext.
   */
  const context = isOffscreenCanvas(canvas)
    ? canvas.getContext("2d", settings)
    : canvas.getContext("2d", settings);
  if (!context) {
    throw new Error(`${subject}: failed to create canvas context`);
  }
  return context;
}

function isOffscreenCanvas(canvas: UICanvas): canvas is OffscreenCanvas {
  return typeof OffscreenCanvas !== "undefined" && canvas instanceof OffscreenCanvas;
}

/**
 * Creates a CanvasTexture that works on WebGL1 with any canvas size and no extensions:
 * - ClampToEdge wrapping (required for NPOT in WebGL1)
 * - linear filtering without mipmaps
 * - RGBA, UnsignedByte format
 * - sRGB color space when supported, no color space otherwise
 */
export function createCanvasTexture(canvas: UICanvas): CanvasTexture {
  const texture = new CanvasTexture(
    canvas,
    UVMapping,
    ClampToEdgeWrapping,
    ClampToEdgeWrapping,
    LinearFilter,
    LinearFilter,
    RGBAFormat,
    UnsignedByteType,
    1,
  );
  texture.colorSpace = checkSRGBSupport() ? SRGBColorSpace : NoColorSpace;
  texture.generateMipmaps = false;
  /*
   * The typings of three 0.181 and later make CanvasTexture generic over its image, with
   * HTMLCanvasElement as the default. Earlier ones have no type parameter to name UICanvas.
   */
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- needed from three 0.181 on
  return texture as CanvasTexture;
}

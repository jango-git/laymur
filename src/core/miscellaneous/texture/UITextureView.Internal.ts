import { Texture } from "three";

export const TEXTURE_DEFAULT_TEXTURE = new Texture();
export const TEXTURE_DEFAULT_SIZE = 2;

/** Size fields of the possible texture image sources */
interface UITextureImageSize {
  /** HTMLImageElement */
  naturalWidth?: number;
  naturalHeight?: number;
  /** HTMLVideoElement */
  videoWidth?: number;
  videoHeight?: number;
  /** Canvas, OffscreenCanvas, ImageBitmap, data of a DataTexture */
  width?: number;
  height?: number;
}

/** First positive size, or the default size when none is positive */
function firstKnownSize(...sizes: (number | undefined)[]): number {
  return sizes.find((size) => size !== undefined && size > 0) ?? TEXTURE_DEFAULT_SIZE;
}

/**
 * Pixel size of a texture image, which is one of an image, a video, a canvas, a bitmap or the
 * data of a DataTexture. An image or video that is not loaded yet reports 0, which is taken as
 * unknown.
 */
export function getTextureImageSize(texture: Texture): UITextureSize {
  const image = texture.image as UITextureImageSize | null | undefined;
  return {
    w: firstKnownSize(image?.naturalWidth, image?.videoWidth, image?.width),
    h: firstKnownSize(image?.naturalHeight, image?.videoHeight, image?.height),
  };
}

/** Rectangle in pixels, y down from the top edge */
export interface UITextureRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Size in pixels */
export interface UITextureSize {
  w: number;
  h: number;
}

/** Transparent padding around the visible content, in world units */
export interface UITextureTrim {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Sprite of a texture atlas */
export interface UITextureAtlasConfig {
  texture: Texture;
  /** Rectangle in atlas containing sprite */
  frame: UITextureRect;
  /** Whether sprite is rotated 90 degrees clockwise */
  rotated?: boolean;
  /** Position and size within original image before trimming */
  spriteSourceSize: UITextureRect;
  /** Original image dimensions before trimming */
  sourceSize: UITextureSize;
  /** Source pixels per world unit, 1 by default */
  scale?: number;
}

/** Texture configuration from direct texture or atlas sprite */
export type UITextureConfig = Texture | UITextureAtlasConfig;

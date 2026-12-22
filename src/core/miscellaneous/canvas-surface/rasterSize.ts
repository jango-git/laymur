/** Raster scales are rounded up to powers of two in steps of a quarter */
const RASTER_SCALE_STEPS_PER_OCTAVE = 4;
/** Longest side of a raster in pixels, kept within canvas limits of mobile browsers */
const RASTER_MAX_SIDE = 4096;
/** Smallest side of a raster in pixels */
export const RASTER_MIN_SIDE = 2;

/**
 * Calculates the scale content is rasterized at. The required scale is rounded up to a step,
 * so content that resizes smoothly is redrawn only when it crosses a step, and at most about 19%
 * sharper than needed. The scale is then lowered until the longer side fits the raster limit.
 * @param width Content width in content units
 * @param height Content height in content units
 * @param requiredScale Raster pixels per content unit needed for the content to look sharp
 * @returns Raster pixels per content unit
 */
export function calculateRasterScale(width: number, height: number, requiredScale: number): number {
  const steps = Math.ceil(Math.log2(requiredScale) * RASTER_SCALE_STEPS_PER_OCTAVE - 1e-6);
  const scale = Math.pow(2, steps / RASTER_SCALE_STEPS_PER_OCTAVE);
  return Math.min(scale, RASTER_MAX_SIDE / Math.max(width, height, 1));
}

/**
 * Calculates a side of a raster in whole pixels
 * @param size Side of the content in content units
 * @param scale Raster pixels per content unit
 */
export function calculateRasterSide(size: number, scale: number): number {
  return Math.max(Math.ceil(size * scale), RASTER_MIN_SIDE);
}

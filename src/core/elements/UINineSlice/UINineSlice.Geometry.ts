import { Vector4 } from "three";

import type { UIInsets } from "../../miscellaneous/insets/UIInsets.js";
import type { UITextureTrim } from "../../miscellaneous/texture/UITextureView.Internal.js";
import type { UITextureView } from "../../miscellaneous/texture/UITextureView.js";
import { UINineSliceRegionMode } from "./UINineSlice.Internal.js";

/** Placement of the trimmed frame on the element and its split into slices */
export interface UINineSliceGeometry {
  /** Distance from each edge of the element to the drawn frame, in layer units */
  readonly trim: UITextureTrim;
  /** Corner sizes in the texture as fractions of the frame: left, right, top, bottom */
  readonly borders: Vector4;
  /** Corner sizes on the element as fractions of the drawn frame: left, right, top, bottom */
  readonly regions: Vector4;
}

const TEMP_GEOMETRY: UINineSliceGeometry = {
  trim: { left: 0, right: 0, top: 0, bottom: 0 },
  borders: new Vector4(),
  regions: new Vector4(),
};
const TEMP_REGIONS = new Vector4();

/** Part of a whole, from 0 to 1, 0 for an empty whole */
function toFraction(part: number, whole: number): number {
  return whole > 0 ? Math.min(1, Math.max(0, part / whole)) : 0;
}

/** Regions in layer units, shrunk by one factor until opposite ones fit the element */
function computeFittedRegions(
  regions: UIInsets,
  mode: UINineSliceRegionMode,
  width: number,
  height: number,
): Vector4 {
  const result = regions.toVector4(TEMP_REGIONS);
  if (mode === UINineSliceRegionMode.NORMALIZED) {
    result.set(result.x * width, result.y * width, result.z * height, result.w * height);
  }

  const horizontal = result.x + result.y;
  const vertical = result.z + result.w;
  const fitHorizontal = horizontal > width ? width / horizontal : 1;
  const fitVertical = vertical > height ? height / vertical : 1;
  return result.multiplyScalar(Math.min(fitHorizontal, fitVertical));
}

/**
 * Drawn length of a trim. The part inside a corner is scaled as the corner, the part inside the
 * middle as the middle. Every length is measured along one axis from the trimmed edge.
 * @param trim Trim in the source
 * @param source Source size
 * @param size Element size
 * @param nearBorder Corner at the trimmed edge, in the source
 * @param farBorder Opposite corner, in the source
 * @param nearRegion Corner at the trimmed edge, on the element
 * @param farRegion Opposite corner, on the element
 */
function computeDrawnTrim(
  trim: number,
  source: number,
  size: number,
  nearBorder: number,
  farBorder: number,
  nearRegion: number,
  farRegion: number,
): number {
  const middleBorder = source - nearBorder - farBorder;
  const middleRegion = size - nearRegion - farRegion;

  return (
    nearRegion * toFraction(trim, nearBorder) +
    middleRegion * toFraction(trim - nearBorder, middleBorder) +
    farRegion * toFraction(trim - source + farBorder, farBorder)
  );
}

/**
 * Geometry of a nine-slice drawn at the given size. Returns a shared object, valid until the
 * next call.
 * @param borders Corner sizes as fractions of the untrimmed source
 * @param regions Corner sizes on the element, read by `mode`
 */
export function computeNineSliceGeometry(
  texture: UITextureView,
  borders: UIInsets,
  regions: UIInsets,
  mode: UINineSliceRegionMode,
  width: number,
  height: number,
): Readonly<UINineSliceGeometry> {
  const { width: sourceWidth, height: sourceHeight, trim } = texture;
  const fitted = computeFittedRegions(regions, mode, width, height);

  const left = borders.left * sourceWidth;
  const right = borders.right * sourceWidth;
  const top = borders.top * sourceHeight;
  const bottom = borders.bottom * sourceHeight;

  const drawn = TEMP_GEOMETRY.trim;
  drawn.left = computeDrawnTrim(trim.left, sourceWidth, width, left, right, fitted.x, fitted.y);
  drawn.right = computeDrawnTrim(trim.right, sourceWidth, width, right, left, fitted.y, fitted.x);
  drawn.top = computeDrawnTrim(trim.top, sourceHeight, height, top, bottom, fitted.z, fitted.w);
  drawn.bottom = computeDrawnTrim(
    trim.bottom,
    sourceHeight,
    height,
    bottom,
    top,
    fitted.w,
    fitted.z,
  );

  const frameWidth = sourceWidth - trim.left - trim.right;
  const frameHeight = sourceHeight - trim.top - trim.bottom;
  TEMP_GEOMETRY.borders.set(
    toFraction(left - trim.left, frameWidth),
    toFraction(right - trim.right, frameWidth),
    toFraction(top - trim.top, frameHeight),
    toFraction(bottom - trim.bottom, frameHeight),
  );

  const drawnWidth = width - drawn.left - drawn.right;
  const drawnHeight = height - drawn.top - drawn.bottom;
  TEMP_GEOMETRY.regions.set(
    toFraction(fitted.x - drawn.left, drawnWidth),
    toFraction(fitted.y - drawn.right, drawnWidth),
    toFraction(fitted.z - drawn.top, drawnHeight),
    toFraction(fitted.w - drawn.bottom, drawnHeight),
  );

  return TEMP_GEOMETRY;
}

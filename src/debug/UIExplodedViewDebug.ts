import { Euler, MathUtils, Matrix4, OrthographicCamera, Quaternion, Vector3 } from "three";

import type { UILayer } from "../core/index.js";
import { assertValidNumber, assertValidPositiveNumber } from "../core/miscellaneous/asserts.js";

export interface UIExplodedViewDebugOptions {
  /** Turn around the vertical axis of the layer at full progress, in radians. Default: -0.6. */
  yaw: number;
  /** Tilt around the horizontal axis of the layer at full progress, in radians. Default: 0.5. */
  pitch: number;
  /**
   * Factor the depths of the elements are spread by at full progress. Elements next to each other
   * in the draw order stand this many layer units apart, fewer in a layer of more than 1024
   * elements. Default: 4.
   */
  spacing: number;
  /** 0 shows the layer as it is, 1 at the full angle and spacing. Clamped to 0..1. Default: 1. */
  progress: number;
}

const DEFAULT_OPTIONS: UIExplodedViewDebugOptions = {
  yaw: -0.6,
  pitch: 0.5,
  spacing: 4,
  progress: 1,
};

const TEMP_EULER = new Euler(0, 0, 0, "YXZ");
const TEMP_QUATERNION = new Quaternion();
const TEMP_CORNER = new Vector3();
const TEMP_INVERSE = new Matrix4();
const TEMP_SPREAD = new Matrix4();
const TEMP_OFFSET = new Vector3();
const TEMP_CENTER = new Vector3();
const PREVIOUS_MATRIX = new Matrix4();
const PREVIOUS_PROJECTION = new Matrix4();

/** Room around the stack in the frame, as a share of its size */
const FRAME_MARGIN = 0.05;

/**
 * Shows a layer at an angle with its elements moved apart by their draw order, as a view
 * hierarchy debugger does, with an orthographic camera. The layer takes no input while the view
 * is shown, and its input mode stays as the application set it. At progress 0 the layer looks as
 * it is and draws with its own camera again. Only the camera spreads the elements, the layer
 * itself is not changed. Not for `UIWorldLayer`, which has no camera of its own.
 */
export class UIExplodedViewDebug {
  private readonly camera = new OrthographicCamera();
  /** Camera transform in the spread space, before the spread is applied */
  private readonly view = new OrthographicCamera();
  private readonly options: UIExplodedViewDebugOptions;
  private applied = false;

  constructor(
    public readonly layer: UILayer,
    options?: Partial<UIExplodedViewDebugOptions>,
  ) {
    if (!layer.hasOwnCamera) {
      throw new Error(
        "UIExplodedViewDebug.constructor.layer: the layer is drawn by the scene of the user",
      );
    }
    this.options = { ...DEFAULT_OPTIONS, ...options };
    this.camera.matrixAutoUpdate = false;
    this.validate("UIExplodedViewDebug.constructor.options");
    this.layer.signalSynchronizing.on(this.onSynchronizing);
  }

  public get yaw(): number {
    return this.options.yaw;
  }

  public get pitch(): number {
    return this.options.pitch;
  }

  public get spacing(): number {
    return this.options.spacing;
  }

  public get progress(): number {
    return this.options.progress;
  }

  public set yaw(value: number) {
    assertValidNumber(value, "UIExplodedViewDebug.yaw");
    this.options.yaw = value;
  }

  public set pitch(value: number) {
    assertValidNumber(value, "UIExplodedViewDebug.pitch");
    this.options.pitch = value;
  }

  public set spacing(value: number) {
    assertValidPositiveNumber(value, "UIExplodedViewDebug.spacing");
    this.options.spacing = value;
  }

  public set progress(value: number) {
    assertValidNumber(value, "UIExplodedViewDebug.progress");
    this.options.progress = MathUtils.clamp(value, 0, 1);
  }

  /** Shows the layer as it is again and stops following it */
  public destroy(): void {
    this.layer.signalSynchronizing.off(this.onSynchronizing);
    this.restore();
  }

  private validate(subject: string): void {
    assertValidNumber(this.options.yaw, `${subject}.yaw`);
    assertValidNumber(this.options.pitch, `${subject}.pitch`);
    assertValidPositiveNumber(this.options.spacing, `${subject}.spacing`);
    assertValidNumber(this.options.progress, `${subject}.progress`);
    this.options.progress = MathUtils.clamp(this.options.progress, 0, 1);
  }

  private restore(): void {
    if (!this.applied) {
      return;
    }
    this.applied = false;
    this.layer.setViewCamera(null);
  }

  /**
   * Frames the turned stack of the elements, spread along the normal of the layer. The frame
   * keeps the aspect of the layer, so that at progress 0 it is the frame of the layer camera.
   * The camera matrix is the inverse of the spread times the view placed in the spread space, so
   * its inverse, the view matrix, scales layer depths by the spread before the view applies. The
   * layer draws again only when the camera changed.
   */
  private apply(): void {
    const { yaw, pitch, spacing, progress } = this.options;
    const { width, height } = this.layer;
    const zScale = 1 + (spacing - 1) * progress;

    const depth = this.layer.orderWrapper.maxDepth * zScale;
    const center = TEMP_CENTER.set(width / 2, height / 2, depth / 2);
    TEMP_EULER.set(pitch * progress, yaw * progress, 0);
    TEMP_QUATERNION.setFromEuler(TEMP_EULER);

    const view = this.view;
    const distance = Math.max(width, height, depth) * 2;
    view.quaternion.copy(TEMP_QUATERNION);
    view.position
      .copy(center)
      .add(TEMP_OFFSET.set(0, 0, distance).applyQuaternion(TEMP_QUATERNION));
    view.updateMatrixWorld(true);
    TEMP_INVERSE.copy(view.matrixWorld).invert();

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let index = 0; index < 8; index++) {
      TEMP_CORNER.set(
        index & 1 ? width : 0,
        index & 2 ? height : 0,
        index & 4 ? depth : 0,
      ).applyMatrix4(TEMP_INVERSE);
      minX = Math.min(minX, TEMP_CORNER.x);
      maxX = Math.max(maxX, TEMP_CORNER.x);
      minY = Math.min(minY, TEMP_CORNER.y);
      maxY = Math.max(maxY, TEMP_CORNER.y);
      minZ = Math.min(minZ, TEMP_CORNER.z);
      maxZ = Math.max(maxZ, TEMP_CORNER.z);
    }

    const aspect = width / height;
    let halfWidth = ((maxX - minX) / 2) * (1 + FRAME_MARGIN * progress);
    let halfHeight = ((maxY - minY) / 2) * (1 + FRAME_MARGIN * progress);
    if (halfWidth / halfHeight < aspect) {
      halfWidth = halfHeight * aspect;
    } else {
      halfHeight = halfWidth / aspect;
    }
    const middleX = (minX + maxX) / 2;
    const middleY = (minY + maxY) / 2;
    const camera = this.camera;
    PREVIOUS_MATRIX.copy(camera.matrix);
    PREVIOUS_PROJECTION.copy(camera.projectionMatrix);
    camera.matrix.multiplyMatrices(TEMP_SPREAD.makeScale(1, 1, 1 / zScale), view.matrixWorld);
    camera.updateMatrixWorld(true);
    camera.left = middleX - halfWidth;
    camera.right = middleX + halfWidth;
    camera.bottom = middleY - halfHeight;
    camera.top = middleY + halfHeight;
    camera.near = -maxZ - 1;
    camera.far = -minZ + 1;
    camera.updateProjectionMatrix();

    if (!this.applied) {
      this.applied = true;
      this.layer.setViewCamera(camera);
    } else if (
      !camera.matrix.equals(PREVIOUS_MATRIX) ||
      !camera.projectionMatrix.equals(PREVIOUS_PROJECTION)
    ) {
      this.layer.invalidate();
    }
  }

  private readonly onSynchronizing = (): void => {
    if (this.options.progress > 0) {
      this.apply();
    } else {
      this.restore();
    }
  };
}

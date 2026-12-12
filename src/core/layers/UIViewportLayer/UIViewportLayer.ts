import type { Camera, Vector2, WebGLRenderer } from "three";
import { MathUtils, Ray, Vector3 } from "three";

import type { Vector2Like } from "../../miscellaneous/math.js";
import type { UIResizePolicy } from "../../miscellaneous/resize-policy/UIResizePolicy.js";
import { UIPagePointerInput } from "../../miscellaneous/UIPagePointerInput.js";
import type { UIViewport } from "../../miscellaneous/viewport/UIViewport.js";
import { UIWindowViewport } from "../../miscellaneous/viewport/UIWindowViewport.js";
import {
  calculateLayerOrientation,
  LAYER_DEFAULT_COLOR_OUTPUT,
} from "../UILayer/UILayer.Internal.js";
import { UILayer } from "../UILayer/UILayer.js";
import { UICanvasOutput } from "../UILayerOutput/UICanvasOutput.js";
import type { UIViewportLayerOptions } from "./UIViewportLayer.Internal.js";
import { VIEWPORT_LAYER_DEFAULT_RESIZE_POLICY } from "./UIViewportLayer.Internal.js";

const TEMP_POSITION = { x: 0, y: 0 };
const TEMP_RAY_NEAR = new Vector3();
const TEMP_RAY_FAR = new Vector3();

/**
 * Layer covering a part of the page given by its viewport, the whole window by default. Follows
 * the viewport size through the resize policy and takes pointer input from the window, relative
 * to the viewport, while {@link pageInput} is on.
 */
export class UIViewportLayer extends UILayer {
  private readonly viewportInternal: UIViewport;
  private readonly ownsViewport: boolean;
  /** Listener of the page while {@link pageInput} is on */
  private pagePointerInput: UIPagePointerInput | null = null;
  private resizePolicyInternal: UIResizePolicy;
  /** Policy version the layer was last sized by. -1 forces a resize. */
  private appliedPolicyVersion: number;
  /** World units per viewport pixel the layer was last sized by */
  private appliedScale: number;

  constructor(options?: Partial<UIViewportLayerOptions>) {
    const resizePolicy = options?.resizePolicy ?? VIEWPORT_LAYER_DEFAULT_RESIZE_POLICY;
    const viewport = options?.viewport ?? new UIWindowViewport();
    if (viewport.destroyed) {
      throw new Error("UIViewportLayer.constructor.options.viewport: viewport is destroyed");
    }

    /*
     * A viewport not laid out yet has no size. The layer starts with the default size and resizes
     * once the viewport gets one.
     */
    const hasSize = viewport.width > 0 && viewport.height > 0;
    const orientation = hasSize
      ? calculateLayerOrientation(
          viewport.width,
          viewport.height,
          options?.squareAspectRange ?? null,
        )
      : undefined;
    const scale =
      orientation === undefined
        ? 1
        : resizePolicy.calculateScale(viewport.width, viewport.height, orientation);

    super(
      {
        ...(hasSize ? { width: viewport.width * scale, height: viewport.height * scale } : {}),
        ...options,
      },
      {
        orientation,
        output: new UICanvasOutput(options?.colorOutput ?? LAYER_DEFAULT_COLOR_OUTPUT),
      },
    );

    this.viewportInternal = viewport;
    this.ownsViewport = options?.viewport === undefined;
    this.resizePolicyInternal = resizePolicy;
    this.appliedPolicyVersion = hasSize ? resizePolicy.version : -1;
    this.appliedScale = scale;
    viewport.signalResized.on(this.onResize);
    this.pageInput = options?.pageInput ?? true;
  }

  /** Part of the page the layer covers */
  public get viewport(): UIViewport {
    return this.viewportInternal;
  }

  /** Strategy for scaling the viewport size to the layer size. A change applies on the next render. */
  public get resizePolicy(): UIResizePolicy {
    return this.resizePolicyInternal;
  }

  /**
   * Whether the layer takes the pointer events of the page. Turned off, it takes only the events
   * passed through the pointer methods, such as those of a cursor drawn by the application while
   * the mouse is captured, and cancelling them when the window loses focus is left to the
   * application. Turning it off cancels the pointers the layer holds.
   */
  public get pageInput(): boolean {
    return this.pagePointerInput !== null;
  }

  public set resizePolicy(value: UIResizePolicy) {
    if (this.resizePolicyInternal !== value) {
      this.resizePolicyInternal = value;
      this.appliedPolicyVersion = -1;
    }
  }

  public set pageInput(value: boolean) {
    if (value === this.pageInput || this.destroyed) {
      return;
    }
    if (value) {
      this.pagePointerInput = new UIPagePointerInput({
        onPointerDown: this.onPointerDown,
        onPointerMove: this.onPointerMove,
        onPointerUp: this.onPointerUp,
        onPointerCancel: this.onPointerCancel,
        onFocusLost: this.onFocusLost,
      });
    } else {
      this.pagePointerInput?.destroy();
      this.pagePointerInput = null;
      this.cancelPointers();
    }
  }

  /**
   * Removes event listeners and destroys the layer with its elements and constraints. The
   * viewport is destroyed too, unless it was passed in the options.
   */
  public override destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.viewportInternal.signalResized.off(this.onResize);
    if (this.ownsViewport) {
      this.viewportInternal.destroy();
    }
    this.pagePointerInput?.destroy();
    this.pagePointerInput = null;
    super.destroy();
  }

  /**
   * Projects a world position to layer coordinates
   * @param result Vector to write into. Its z is the normalized device depth.
   */
  public projectWorldPosition(position: Vector3, camera: Camera, result = new Vector3()): Vector3 {
    result.copy(position).project(camera);
    result.x = MathUtils.mapLinear(result.x, -1, 1, this.x, this.oppositeX);
    result.y = MathUtils.mapLinear(result.y, -1, 1, this.y, this.oppositeY);
    return result;
  }

  /**
   * Projects layer coordinates to a world position
   * @param z Normalized device depth, -1 at the near plane and 1 at the far plane
   * @param result Vector to write into
   */
  public projectLayerPosition(
    position: Vector2,
    camera: Camera,
    z = -1,
    result = new Vector3(),
  ): Vector3 {
    return result
      .set(
        MathUtils.mapLinear(position.x, this.x, this.oppositeX, -1, 1),
        MathUtils.mapLinear(position.y, this.y, this.oppositeY, -1, 1),
        z,
      )
      .unproject(camera);
  }

  /**
   * Builds a ray from the camera through a position in layer coordinates
   * @param result Ray to write into
   * @returns Ray starting at the near plane
   */
  public buildRay(position: Vector2, camera: Camera, result = new Ray()): Ray {
    const near = this.projectLayerPosition(position, camera, -1, TEMP_RAY_NEAR);
    const far = this.projectLayerPosition(position, camera, 1, TEMP_RAY_FAR);
    return result.set(near, far.sub(near).normalize());
  }

  protected override refreshOrientation(): void {
    if (this.viewportInternal.width > 0 && this.viewportInternal.height > 0) {
      this.onResize();
    } else {
      super.refreshOrientation();
    }
  }

  /** Follows a changed resize policy, and the pixel ratio of the renderer */
  protected override prepareOutput(renderer: WebGLRenderer): void {
    if (this.resizePolicy.version !== this.appliedPolicyVersion) {
      this.onResize();
    }
    this.setPixelDensity(renderer.getPixelRatio() / this.appliedScale);
  }

  private readonly onResize = (): void => {
    const { width, height } = this.viewportInternal;
    if (width <= 0 || height <= 0) {
      /*
       * Hidden or not laid out, so the last size is kept until the viewport gets one. Input is
       * ignored meanwhile, so a press held now would never end.
       */
      this.cancelPointers();
      return;
    }
    const orientation = this.calculateOrientation(width, height);
    const scale = this.resizePolicy.calculateScale(width, height, orientation);
    this.appliedPolicyVersion = this.resizePolicy.version;
    this.appliedScale = scale;
    this.resizeInternal(width * scale, height * scale, orientation);
  };

  /**
   * The release of a pointer pressed when the page is hidden or the window loses focus is often
   * never reported, leaving it captured, so such pointers are cancelled right away
   */
  private readonly onFocusLost = (): void => {
    this.cancelPointers();
  };

  /** Presses outside the viewport are ignored */
  private readonly onPointerDown = (event: PointerEvent): void => {
    const position = this.mapPointer(event, true);
    if (position !== null) {
      this.pressPointer(position.x, position.y, event.pointerId);
    }
  };

  /**
   * A pressed pointer is followed anywhere on the page. A hovering one leaves the layer once it
   * leaves the viewport.
   */
  private readonly onPointerMove = (event: PointerEvent): void => {
    const pressed = event.buttons !== 0;
    const position = this.mapPointer(event, !pressed);
    if (position !== null) {
      this.movePointer(position.x, position.y, event.pointerId, pressed);
    } else if (!pressed) {
      this.cancelPointer(event.pointerId);
    }
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    const position = this.mapPointer(event, false);
    if (position !== null) {
      this.releasePointer(position.x, position.y, event.pointerId, event.pointerType === "mouse");
    }
  };

  private readonly onPointerCancel = (event: PointerEvent): void => {
    this.cancelPointer(event.pointerId);
  };

  /**
   * Position of a window pointer event in layer coordinates, relative to the viewport
   * @param insideOnly Whether a pointer outside the viewport is ignored
   * @returns Null while the viewport has no size, or for an ignored pointer
   */
  private mapPointer(event: PointerEvent, insideOnly: boolean): Vector2Like | null {
    /*
     * Relative to the viewport, not to event.target, since an HTML element over the canvas (a
     * store button, an ad network overlay) would shift the position by its own offset
     */
    const viewport = this.viewportInternal;
    if (viewport.width <= 0 || viewport.height <= 0) {
      return null;
    }
    const position = viewport.toLocal(event.clientX, event.clientY, TEMP_POSITION);
    /* Reading the box may have resized the viewport */
    if (viewport.width <= 0 || viewport.height <= 0) {
      return null;
    }
    if (
      insideOnly &&
      (position.x < 0 ||
        position.y < 0 ||
        position.x > viewport.width ||
        position.y > viewport.height)
    ) {
      return null;
    }
    position.x *= this.width / viewport.width;
    position.y *= this.height / viewport.height;
    return position;
  }
}

import type { Camera, Object3D, Scene } from "three";
import { Raycaster, Vector2 } from "three";

import { UIPagePointerInput } from "../../miscellaneous/UIPagePointerInput.js";
import type { UILayer } from "../UILayer/UILayer.js";
import { UILayerPlane } from "../UITextureLayer/UILayerPlane.js";
import type { UIWorldLayer } from "../UIWorldLayer/UIWorldLayer.js";

const TEMP_POSITION = new Vector2();
const TEMP_NDC = new Vector2();
const RAYCASTER = new Raycaster();

/** Layer in a scene that takes the pointer events of the page through `UIScenePointerInput` */
export type UIScenePointerTarget = UIWorldLayer | UILayerPlane;

/**
 * Passes the pointer events of the page to a layer shown in a scene: a `UIWorldLayer`, or a
 * `UITextureLayer` on a `UILayerPlane`. Each event is cast from the camera through the element
 * the scene is drawn into, onto the infinite plane of the layer, so a drag that leaves the layer
 * or the element keeps its pointer. A press is taken only inside the element and inside the
 * bounds of the layer, while the target is shown, that is while it and its parents are visible up
 * to a scene. Several planes can show one layer, each with an input of its own. Objects of the
 * scene in front of the layer do not stop the events. To test them, raycast the scene yourself
 * and pass the hits on with the pointer methods of the layer. The input stops by itself once the layer or the plane
 * is destroyed, and then cancels the pointers it passed on.
 *
 * ```ts
 * const input = new UIScenePointerInput(layer, camera, renderer.domElement);
 * input.destroy();
 * ```
 */
export class UIScenePointerInput {
  /** Layer the events go to */
  public readonly layer: UILayer;
  /** Camera the scene is drawn with */
  public camera: Camera;

  private readonly pagePointerInput: UIPagePointerInput;
  /** Pointers passed on to the layer and not ended yet */
  private readonly pointers = new Set<number>();
  private destroyedInternal = false;

  /**
   * @param target Layer, or the plane showing it
   * @param camera Camera the scene is drawn with
   * @param element Element the scene is drawn into, usually `renderer.domElement`
   * @throws If the layer or the plane is destroyed
   */
  constructor(
    public readonly target: UIScenePointerTarget,
    camera: Camera,
    public readonly element: HTMLElement,
  ) {
    this.layer = target instanceof UILayerPlane ? target.layer : target;
    if (this.layer.destroyed || (target instanceof UILayerPlane && target.destroyed)) {
      throw new Error("UIScenePointerInput.constructor.target: destroyed");
    }
    this.camera = camera;
    this.pagePointerInput = new UIPagePointerInput({
      onPointerDown: this.onPointerDown,
      onPointerMove: this.onPointerMove,
      onPointerUp: this.onPointerUp,
      onPointerCancel: this.onPointerCancel,
      onFocusLost: this.onFocusLost,
    });
    this.layer.signalDestroyed.on(this.handleLayerDestroyed);
    if (target instanceof UILayerPlane) {
      target.signalDestroyed.on(this.handlePlaneDestroyed);
    }
  }

  public get destroyed(): boolean {
    return this.destroyedInternal;
  }

  /** Object of the scene the layer is shown with */
  private get targetObject(): Object3D {
    return this.target instanceof UILayerPlane ? this.target : this.target.object;
  }

  /** Stops listening to the page and cancels the pointers it passed on */
  public destroy(): void {
    if (this.stop()) {
      this.cancelPointers();
    }
  }

  /** @returns Whether the input was still listening */
  private stop(): boolean {
    if (this.destroyedInternal) {
      return false;
    }
    this.destroyedInternal = true;
    this.pagePointerInput.destroy();
    this.layer.signalDestroyed.off(this.handleLayerDestroyed);
    if (this.target instanceof UILayerPlane) {
      this.target.signalDestroyed.off(this.handlePlaneDestroyed);
    }
    return true;
  }

  private cancelPointers(): void {
    for (const identifier of [...this.pointers]) {
      this.cancelPointer(identifier);
    }
  }

  private cancelPointer(identifier: number): void {
    if (this.pointers.delete(identifier)) {
      this.layer.cancelPointer(identifier);
    }
  }

  /** Whether the target and its parents are visible, up to a scene */
  private isTargetShown(): boolean {
    let object: Object3D | null = this.targetObject;
    let root: Object3D = object;
    while (object !== null) {
      if (!object.visible) {
        return false;
      }
      root = object;
      object = object.parent;
    }
    return (root as Partial<Scene>).isScene === true;
  }

  /**
   * Layer coordinates of a pointer event, on the infinite plane of the layer
   * @param insideOnly Whether a pointer outside the element or the layer bounds is ignored, as is
   *   a pointer while the target is not shown
   * @returns Null if the pointer is ignored or its ray misses the plane
   */
  private mapPointer(event: PointerEvent, insideOnly: boolean): Vector2 | null {
    const rect = this.element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return null;
    }
    if (
      insideOnly &&
      (event.clientX < rect.left ||
        event.clientX >= rect.right ||
        event.clientY < rect.top ||
        event.clientY >= rect.bottom ||
        !this.isTargetShown())
    ) {
      return null;
    }
    TEMP_NDC.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
    );
    RAYCASTER.setFromCamera(TEMP_NDC, this.camera);
    const position = this.target.intersectRay(RAYCASTER.ray, TEMP_POSITION);
    if (
      insideOnly &&
      position !== null &&
      (position.x < 0 ||
        position.y < 0 ||
        position.x > this.layer.width ||
        position.y > this.layer.height)
    ) {
      return null;
    }
    return position;
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    const position = this.mapPointer(event, true);
    if (position !== null) {
      this.pointers.add(event.pointerId);
      this.layer.pressPointer(position.x, position.y, event.pointerId);
    }
  };

  /**
   * A pressed pointer is followed anywhere on the page. A hovering one leaves the layer once it
   * leaves the element or the layer bounds, or the target is no longer shown.
   */
  private readonly onPointerMove = (event: PointerEvent): void => {
    const pressed = event.buttons !== 0;
    if (pressed && !this.pointers.has(event.pointerId)) {
      return;
    }
    const position = this.mapPointer(event, !pressed);
    if (position !== null) {
      this.pointers.add(event.pointerId);
      this.layer.movePointer(position.x, position.y, event.pointerId, pressed);
    } else if (!pressed) {
      this.cancelPointer(event.pointerId);
    }
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (!this.pointers.has(event.pointerId)) {
      return;
    }
    const position = this.mapPointer(event, false);
    const hovering = event.pointerType === "mouse";
    if (position === null) {
      this.cancelPointer(event.pointerId);
      return;
    }
    if (!hovering) {
      this.pointers.delete(event.pointerId);
    }
    this.layer.releasePointer(position.x, position.y, event.pointerId, hovering);
  };

  private readonly onPointerCancel = (event: PointerEvent): void => {
    this.cancelPointer(event.pointerId);
  };

  private readonly onFocusLost = (): void => {
    this.cancelPointers();
  };

  /** The layer cancels its pointers itself */
  private readonly handleLayerDestroyed = (): void => {
    this.stop();
  };

  private readonly handlePlaneDestroyed = (): void => {
    this.destroy();
  };
}

import type { FerrsignView1, FerrsignView2, FerrsignView3 } from "ferrsign";
import { Ferrsign1, Ferrsign2, Ferrsign3 } from "ferrsign";
import type { Camera, Material, WebGLRenderer } from "three";

import type { UIConstraint } from "../../constraints/UIConstraint.js";
import type { UIAnchor } from "../../elements/UIAnchor/UIAnchor.js";
import {
  assertValidNumber,
  assertValidPositiveNumber,
  assertValidUnitNumber,
} from "../../miscellaneous/asserts.js";
import { UIContextMonitor } from "../../miscellaneous/context-monitor/UIContextMonitor.js";
import type { UIMask } from "../../miscellaneous/mask/UIMask.js";
import { compileObject, whenProgramsReady } from "../../miscellaneous/programCompile.js";
import type { UIPlaneElement } from "../../miscellaneous/shared.js";
import { isUIModeInteractive, isUIModeVisible } from "../../miscellaneous/UIMode.js";
import { UIPriority } from "../../miscellaneous/UIPriority.js";
import { withRenderTarget } from "../../miscellaneous/withRenderTarget.js";
import type { UIInputWrapperView } from "../../wrappers/UIInputWrapper/UIInputWrapper.Internal.js";
import { UIInputWrapper } from "../../wrappers/UIInputWrapper/UIInputWrapper.js";
import type { UIOrderWrapperView } from "../../wrappers/UIOrderWrapper/UIOrderWrapper.Internal.js";
import { UIOrderWrapper } from "../../wrappers/UIOrderWrapper/UIOrderWrapper.js";
import type { UISceneWrapperView } from "../../wrappers/UISceneWrapper/UISceneWrapper.Internal.js";
import { UISceneWrapper } from "../../wrappers/UISceneWrapper/UISceneWrapper.js";
import type {
  UIConstraintConflict,
  UISolverVariable,
  UISolverWrapperView,
} from "../../wrappers/UISolverWrapper/UISolverWrapper.Internal.js";
import { UISolverWrapper } from "../../wrappers/UISolverWrapper/UISolverWrapper.js";
import { UICanvasOutput } from "../UILayerOutput/UICanvasOutput.js";
import type { UILayerOutput } from "../UILayerOutput/UILayerOutput.js";
import type {
  UIAspectRange,
  UILayerCompilation,
  UILayerInputEventData,
  UILayerMode,
  UILayerOptions,
  UILayerOrientation,
  UILayerSetup,
} from "./UILayer.Internal.js";
import {
  calculateLayerOrientation,
  copyValidAspectRange,
  LAYER_DEFAULT_COLOR_OUTPUT,
  LAYER_DEFAULT_MODE,
  LAYER_DEFAULT_NAME,
  LAYER_DEFAULT_OPACITY,
  LAYER_DEFAULT_SIZE,
} from "./UILayer.Internal.js";
import { UILayerInput } from "./UILayerInput.js";

/** Base layer for UI rendering and layout management */
export abstract class UILayer implements UIPlaneElement {
  /** Optional layer name */
  public name = "";
  /** Solver variable for x coordinate */
  public readonly xVariable: UISolverVariable;
  /** Solver variable for y coordinate */
  public readonly yVariable: UISolverVariable;
  /** Solver variable for width */
  public readonly wVariable: UISolverVariable;
  /** Solver variable for height */
  public readonly hVariable: UISolverVariable;

  /**
   * Where the content of the layer is drawn, chosen by the subclass
   * @internal
   */
  protected readonly output: UILayerOutput;
  private readonly orderWrapperInternal = new UIOrderWrapper();
  private readonly inputWrapperInternal = new UIInputWrapper(this.orderWrapperInternal);
  private readonly input = new UILayerInput(this, this.inputWrapperInternal, () =>
    this.acceptsInput(),
  );
  private readonly solverWrapperInternal = new UISolverWrapper((conflicts) => {
    this.reportConflicts(conflicts);
  });
  private readonly sceneWrapperInternal: UISceneWrapper;

  private modeInternal: UILayerMode;
  private orientationInternal: UILayerOrientation;
  private squareAspectRangeInternal: UIAspectRange | null;
  private pixelDensityInternal = 1;

  private readonly signalOrientationChangedInternal = new Ferrsign2<UILayerOrientation, UILayer>();
  private readonly signalModeChangedInternal = new Ferrsign2<UILayerMode, UILayer>();
  private readonly signalUpdatingInternal = new Ferrsign2<number, UILayer>();
  private readonly signalSynchronizingInternal = new Ferrsign1<UILayer>();
  private readonly signalSynchronizedInternal = new Ferrsign1<UILayer>();
  private readonly signalPreparingInternal = new Ferrsign2<WebGLRenderer, UILayer>();
  private readonly signalCompilingInternal = new Ferrsign2<UILayerCompilation, UILayer>();
  private readonly signalResizedInternal = new Ferrsign3<number, number, UILayer>();
  private readonly signalContextLostInternal = new Ferrsign1<UILayer>();
  private readonly signalContextRestoredInternal = new Ferrsign1<UILayer>();
  private readonly signalDestroyedInternal = new Ferrsign1<UILayer>();

  private readonly signalConstraintAddedInternal = new Ferrsign2<UILayer, UIConstraint>();
  private readonly signalConstraintRemovedInternal = new Ferrsign2<UILayer, UIConstraint>();

  private readonly constraintRegistryInternal: UIConstraint[] = [];
  private readonly elementRegistryInternal: UIAnchor[] = [];
  private readonly maskRegistryInternal: UIMask[] = [];
  private contextMonitor: UIContextMonitor | null = null;
  private destroyedInternal = false;

  /** @param setup How the subclass draws and sizes the layer */
  constructor(options: Partial<UILayerOptions>, setup: UILayerSetup = {}) {
    if (process.env.NODE_ENV !== "production" && options.width !== undefined) {
      assertValidPositiveNumber(options.width, "UILayer.constructor.options.width");
    }

    if (process.env.NODE_ENV !== "production" && options.height !== undefined) {
      assertValidPositiveNumber(options.height, "UILayer.constructor.options.height");
    }

    const width = options.width ?? LAYER_DEFAULT_SIZE;
    const height = options.height ?? LAYER_DEFAULT_SIZE;

    this.output = setup.output ?? new UICanvasOutput(LAYER_DEFAULT_COLOR_OUTPUT);
    this.sceneWrapperInternal = new UISceneWrapper(this.output.colorOutput);
    this.output.attach(this.sceneWrapperInternal, width, height);
    this.name = options.name ?? LAYER_DEFAULT_NAME;
    this.modeInternal = options.mode ?? LAYER_DEFAULT_MODE;
    this.output.setLayerVisible(isUIModeVisible(this.modeInternal));
    const squareAspectRange = options.squareAspectRange ?? null;
    this.squareAspectRangeInternal =
      squareAspectRange === null
        ? null
        : copyValidAspectRange(squareAspectRange, "UILayer.constructor.options.squareAspectRange");
    this.orientationInternal = setup.orientation ?? this.calculateOrientation(width, height);
    const opacity = options.opacity ?? LAYER_DEFAULT_OPACITY;
    assertValidUnitNumber(opacity, "UILayer.constructor.options.opacity");
    this.sceneWrapperInternal.setOpacity(opacity);

    this.xVariable = this.solverWrapperInternal.createVariable(0, UIPriority.P0);
    this.yVariable = this.solverWrapperInternal.createVariable(0, UIPriority.P0);
    this.wVariable = this.solverWrapperInternal.createVariable(width, UIPriority.P0);
    this.hVariable = this.solverWrapperInternal.createVariable(height, UIPriority.P0);
  }

  /** Content of the layer, what its elements draw */
  public get sceneWrapper(): UISceneWrapperView {
    return this.sceneWrapperInternal;
  }

  /** @internal */
  public get solverWrapper(): UISolverWrapperView {
    return this.solverWrapperInternal;
  }

  /**
   * Whether the layer is drawn into a texture of its own, whose size is then the size of the
   * current render target while it draws
   * @internal
   */
  public get drawsIntoOwnTexture(): boolean {
    return this.output.ownsRenderTarget;
  }

  /**
   * Whether the layer is drawn with a camera of its own, which `setViewCamera` can replace
   * @internal
   */
  public get hasOwnCamera(): boolean {
    return this.output.hasOwnCamera;
  }

  /** @internal */
  public get orderWrapper(): UIOrderWrapperView {
    return this.orderWrapperInternal;
  }

  /** @internal */
  public get inputWrapper(): UIInputWrapperView {
    return this.inputWrapperInternal;
  }

  /** X coordinate in world units (always 0 for layers) */
  public get x(): number {
    return this.solverWrapperInternal.readVariableValue(this.xVariable);
  }

  /** Y coordinate in world units (always 0 for layers) */
  public get y(): number {
    return this.solverWrapperInternal.readVariableValue(this.yVariable);
  }

  /** Layer width in world units */
  public get width(): number {
    return this.solverWrapperInternal.readVariableValue(this.wVariable);
  }

  /** Layer height in world units */
  public get height(): number {
    return this.solverWrapperInternal.readVariableValue(this.hVariable);
  }

  /** X coordinate of right edge */
  public get oppositeX(): number {
    return this.x + this.width;
  }

  /** Y coordinate of top edge */
  public get oppositeY(): number {
    return this.y + this.height;
  }

  /** X coordinate of horizontal center */
  public get centerX(): number {
    return this.x + this.width / 2;
  }

  /** Y coordinate of vertical center */
  public get centerY(): number {
    return this.y + this.height / 2;
  }

  /**
   * Visibility and interactivity mode. A layer that stops taking input cancels the pressed
   * pointers, since their releases would never arrive.
   */
  public get mode(): UILayerMode {
    return this.modeInternal;
  }

  /** Current orientation based on aspect ratio */
  public get orientation(): UILayerOrientation {
    return this.orientationInternal;
  }

  /**
   * Aspects, width divided by height, the layer counts as square. Null when the layer has no
   * square orientation, and then a layer as wide as high is VERTICAL. On a change the orientation
   * and the size follow at once.
   */
  public get squareAspectRange(): Readonly<UIAspectRange> | null {
    return this.squareAspectRangeInternal;
  }

  /** Signal fired when orientation changes */
  public get signalOrientationChanged(): FerrsignView2<UILayerOrientation, UILayer> {
    return this.signalOrientationChangedInternal;
  }

  /** Signal fired when mode changes */
  public get signalModeChanged(): FerrsignView2<UILayerMode, UILayer> {
    return this.signalModeChangedInternal;
  }

  /**
   * Signal fired on every update of a visible layer with the time since the previous one, see
   * {@link update}. State changes here, such as animations advancing, are drawn on the same
   * frame, since elements write their state into the scene later, on `signalSynchronizing`.
   */
  public get signalUpdating(): FerrsignView2<number, UILayer> {
    return this.signalUpdatingInternal;
  }

  /**
   * Signal fired after `signalUpdating`. Elements write their state into the scene here, so
   * whatever changed on `signalUpdating` is drawn on the same frame, whatever the order of
   * subscription. An object of your own drawn with the layer catches up with the elements here,
   * and changes its state on `signalUpdating`.
   */
  public get signalSynchronizing(): FerrsignView1<UILayer> {
    return this.signalSynchronizingInternal;
  }

  /**
   * Signal fired after `signalSynchronizing`, before the planes are applied to the scene. What
   * needs the state of all elements at once, such as finding them room in a shared texture, goes
   * here.
   * @internal
   */
  public get signalSynchronized(): FerrsignView1<UILayer> {
    return this.signalSynchronizedInternal;
  }

  /**
   * Signal fired by `render` after the update, right before the layer is drawn. Work that needs
   * the renderer goes here, such as drawing a scene into a render target an element shows.
   */
  public get signalPreparing(): FerrsignView2<WebGLRenderer, UILayer> {
    return this.signalPreparingInternal;
  }

  /**
   * Signal fired by `compile` before the programs are built. An element whose objects are created
   * on its first frame creates them here, for the current state and without advancing in time.
   * An element drawn among the planes moves to its current depth here, as on a frame.
   * An element drawing a scene apart from the layer passes it to `compileScene`.
   */
  public get signalCompiling(): FerrsignView2<UILayerCompilation, UILayer> {
    return this.signalCompilingInternal;
  }

  /** Signal fired with the new width and height when the layer is resized */
  public get signalResized(): FerrsignView3<number, number, UILayer> {
    return this.signalResizedInternal;
  }

  /**
   * Signal fired when the WebGL context of the renderer the layer is drawn with is lost. The
   * layer draws nothing until the context is restored, so pause what depends on frames being shown.
   */
  public get signalContextLost(): FerrsignView1<UILayer> {
    return this.signalContextLostInternal;
  }

  /**
   * Signal fired when the WebGL context is restored. The renderer has recreated its GL state by
   * then. Content that lives on the GPU only, such as render targets, has to be redrawn.
   */
  public get signalContextRestored(): FerrsignView1<UILayer> {
    return this.signalContextRestoredInternal;
  }

  /** Signal fired once the layer is destroyed, with its elements, constraints and masks */
  public get signalDestroyed(): FerrsignView1<UILayer> {
    return this.signalDestroyedInternal;
  }

  /** Signal fired for each press the layer takes, before its elements see it */
  public get signalPointerPressed(): FerrsignView1<UILayerInputEventData> {
    return this.input.signalPressed;
  }

  /** Signal fired for each move the layer takes, pressed or hovering */
  public get signalPointerMoved(): FerrsignView1<UILayerInputEventData> {
    return this.input.signalMoved;
  }

  /** Signal fired for each release the layer takes */
  public get signalPointerReleased(): FerrsignView1<UILayerInputEventData> {
    return this.input.signalReleased;
  }

  /**
   * Signal fired when a pointer is cancelled and no release follows: by the browser (a system
   * gesture, scrolling, a popup), by {@link cancelPointer}, or by the layer when it stops taking
   * input, the page is hidden or the window loses focus, since the browser may then never report
   * the release. The position is the last known one and may be meaningless.
   */
  public get signalPointerCancelled(): FerrsignView1<UILayerInputEventData> {
    return this.input.signalCancelled;
  }

  /**
   * Signal fired when a constraint is added. It fires from the base constructor, before the
   * fields of the subclass are set, so read them no sooner than in a microtask or on the next
   * frame.
   */
  public get signalConstraintAdded(): FerrsignView2<UILayer, UIConstraint> {
    return this.signalConstraintAddedInternal;
  }

  /** Signal fired when a constraint is removed */
  public get signalConstraintRemoved(): FerrsignView2<UILayer, UIConstraint> {
    return this.signalConstraintRemovedInternal;
  }

  /** Constraints created on the layer and not destroyed yet */
  public get constraintRegistry(): readonly UIConstraint[] {
    return this.constraintRegistryInternal;
  }

  /** Elements created on the layer and not destroyed yet */
  public get elementRegistry(): readonly UIAnchor[] {
    return this.elementRegistryInternal;
  }

  /** Masks whose source is the layer or one of its elements, not destroyed yet */
  public get maskRegistry(): readonly UIMask[] {
    return this.maskRegistryInternal;
  }

  public get destroyed(): boolean {
    return this.destroyedInternal;
  }

  /**
   * Screen pixels per world unit, as of the last render. Canvas-drawn elements and `UIScene`
   * rasterize at this density, so their content stays sharp on high-DPI screens. 1 for a layer
   * that does not know its screen size.
   */
  public get pixelDensity(): number {
    return this.pixelDensityInternal;
  }

  /**
   * Opacity of the layer, from 0 to 1. It scales the alpha of every element on its own, so
   * where elements overlap the lower ones show through. Elements drawn with
   * `UITransparencyMode.HASH` get a dithered fade, and opaque materials of a `UIObjectElement`
   * ignore it. To fade a `UITextureLayer` as a whole, set the opacity of the material showing its
   * texture instead.
   */
  public get opacity(): number {
    return this.sceneWrapperInternal.opacity;
  }

  public set opacity(value: number) {
    assertValidUnitNumber(value, "UILayer.opacity");
    this.sceneWrapperInternal.setOpacity(value);
  }

  public set mode(value: UILayerMode) {
    if (value !== this.modeInternal) {
      this.modeInternal = value;
      this.output.setLayerVisible(isUIModeVisible(value));
      if (!isUIModeInteractive(value)) {
        this.cancelPointers();
      }
      this.signalModeChangedInternal.emit(this.modeInternal, this);
    }
  }

  public set squareAspectRange(value: Readonly<UIAspectRange> | null) {
    this.squareAspectRangeInternal =
      value === null ? null : copyValidAspectRange(value, "UILayer.squareAspectRange");
    this.refreshOrientation();
  }

  /**
   * Builds the shader programs of all elements of the layer, hidden ones and a hidden layer
   * included, without drawing anything. Programs are built for the current state of the elements
   * and of the renderer, so call it with the render target, color space and tone mapping the
   * layer is drawn with. Does nothing if the layer is destroyed or the WebGL context is lost.
   * @returns Resolves once the programs can be drawn without waiting for the driver. On three
   *   r157 the programs are built during the call and it resolves at once
   */
  public compile(renderer: WebGLRenderer): Promise<void> {
    if (!this.canUseRenderer(renderer)) {
      return Promise.resolve();
    }
    this.prepareOutput(renderer);

    const materials: Material[] = [];
    this.signalCompilingInternal.emit(
      {
        compileScene: (scene, camera, renderTarget): void => {
          materials.push(
            ...withRenderTarget(renderer, renderTarget, () =>
              compileObject(renderer, scene, camera),
            ),
          );
        },
      },
      this,
    );

    if (!this.destroyed) {
      materials.push(...this.output.compile(renderer));
    }
    return whenProgramsReady(renderer, materials);
  }

  /**
   * Advances the layer in time and writes the state of its elements into its scene, without
   * drawing: `signalUpdating`, then `signalSynchronizing`. `render` does it on every frame. A
   * hidden or destroyed layer does nothing.
   * @param deltaTime Time since the previous update in seconds
   */
  public update(deltaTime: number): void {
    assertValidNumber(deltaTime, "UILayer.update.deltaTime");
    this.advance(deltaTime, null);
  }

  /**
   * Advances the layer, writes the state of its elements and draws it, see {@link update}. Call
   * it every frame. A `UIWorldLayer` is only brought up to date, for the render of the scene that
   * follows. Skipped as a whole while the context is lost. Elements compare versions, so nothing
   * changed meanwhile is lost once drawing resumes.
   * @param deltaTime Time since the previous frame in seconds
   */
  public render(renderer: WebGLRenderer, deltaTime: number): void {
    assertValidNumber(deltaTime, "UILayer.render.deltaTime");
    if (!this.canUseRenderer(renderer)) {
      return;
    }
    this.advance(deltaTime, renderer);
    if (this.destroyedInternal || !isUIModeVisible(this.mode)) {
      return;
    }
    this.signalPreparingInternal.emit(renderer, this);
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- A handler may destroy the layer
    if (this.destroyedInternal) {
      return;
    }
    this.output.draw(renderer);
  }

  /**
   * Passes a press on to the elements. A layer that takes the input of the page by itself, such
   * as `UIViewportLayer`, calls it for you. Call it to pass presses of your own, such as the hits
   * of a raycast on a mesh showing the layer.
   * @param x Horizontal position in layer coordinates
   * @param y Vertical position in layer coordinates
   * @param identifier Pointer identifier, such as `PointerEvent.pointerId`
   */
  public pressPointer(x: number, y: number, identifier: number): void {
    this.input.press(x, y, identifier);
  }

  /**
   * Passes a move on to the elements, pressed or hovering
   * @param x Horizontal position in layer coordinates
   * @param y Vertical position in layer coordinates
   * @param pressed Whether a button is held, such as `PointerEvent.buttons !== 0`
   */
  public movePointer(x: number, y: number, identifier: number, pressed: boolean): void {
    this.input.move(x, y, identifier, pressed);
  }

  /**
   * Passes a release on to the elements
   * @param x Horizontal position in layer coordinates
   * @param y Vertical position in layer coordinates
   * @param hovering Whether the pointer stays over the layer after the release, as a mouse does
   */
  public releasePointer(x: number, y: number, identifier: number, hovering: boolean): void {
    this.input.release(x, y, identifier, hovering);
  }

  /**
   * Cancels a pointer, pressed or hovering, with no release following. Call it also when a
   * hovering pointer leaves the layer, so that the element under it stops being hovered.
   */
  public cancelPointer(identifier: number): void {
    this.input.cancel(identifier);
  }

  /**
   * Marks the content of the layer as changed. A layer drawn only when its content changes, such
   * as `UITextureLayer`, then draws on its next render. Changes made through elements and
   * `sceneWrapper` and uploads of the textures of elements are noticed without it. Call it for
   * content that changes otherwise, such as an object of your own changed without
   * `sceneWrapper` or a render target your code draws into, shown by an element. A layer drawn
   * every frame ignores it.
   */
  public invalidate(): void {
    this.sceneWrapperInternal.invalidate();
  }

  /**
   * Cancels every pressed and hovering pointer, for its elements and for the layer, as when the
   * window loses focus. No release of those pointers is reported, and a press stays cancelled
   * until it ends.
   */
  public cancelPointers(): void {
    this.input.cancelAll();
  }

  /**
   * Destroys all elements, constraints and masks of the layer, those tied to the layer itself
   * included, and frees the GPU resources of the layer. Textures are left to their owners.
   * Pointers the layer knows are reported cancelled first, see {@link cancelPointers}. Does
   * nothing if the layer is already destroyed.
   */
  public destroy(): void {
    if (this.destroyedInternal) {
      return;
    }
    this.destroyedInternal = true;
    this.bindContextMonitor(null);
    this.input.cancelAll();

    for (const element of [...this.elementRegistryInternal]) {
      element.destroy();
    }
    this.destroyMasksUsingSource(this);
    for (const constraint of [...this.constraintRegistryInternal]) {
      constraint.destroy();
    }
    this.input.clear();
    this.sceneWrapperInternal.destroy();
    this.output.destroy();
    this.signalDestroyedInternal.emit(this);
  }

  /**
   * Shows the scene with another camera, as a debug view does, or with the camera of the layer
   * again for null. While a camera is set the layer takes no input, since the elements are not
   * where the pointers see them.
   * @throws For a layer drawn by the scene of the user, see `hasOwnCamera`
   * @internal
   */
  public setViewCamera(camera: Camera | null): void {
    this.output.setViewCamera(camera);
    if (camera !== null) {
      this.cancelPointers();
    }
  }

  /**
   * Destroys the constraints that refer to any of the solver variables, so that an element
   * can remove its variables.
   * @internal
   */
  public destroyConstraintsUsingVariables(variables: readonly UISolverVariable[]): void {
    for (const constraint of this.solverWrapperInternal.findOwners(variables)) {
      constraint.destroy();
    }
  }

  /**
   * Destroys the masks that follow the given source, so that the source can be removed.
   * @internal
   */
  public destroyMasksUsingSource(source: UIAnchor | UILayer): void {
    for (const mask of [...this.maskRegistryInternal]) {
      if (mask.source === source) {
        mask.destroy();
      }
    }
  }

  /** @internal */
  public addMask(mask: UIMask): void {
    if (this.destroyedInternal) {
      throw new Error(`UILayer.addMask: layer is destroyed`);
    }
    this.maskRegistryInternal.push(mask);
  }

  /** @internal */
  public removeMask(mask: UIMask): void {
    const index = this.maskRegistryInternal.indexOf(mask);
    if (index === -1) {
      throw new Error(`UILayer.removeMask: mask is not found in this layer`);
    }
    this.maskRegistryInternal.splice(index, 1);
  }

  /** @internal */
  public addElement(element: UIAnchor): void {
    if (this.destroyedInternal) {
      throw new Error(`UILayer.addElement: layer is destroyed`);
    }
    this.elementRegistryInternal.push(element);
  }

  /** @internal */
  public removeElement(element: UIAnchor): void {
    const index = this.elementRegistryInternal.indexOf(element);
    if (index === -1) {
      throw new Error(`UILayer.removeElement: element is not found in this layer`);
    }
    this.elementRegistryInternal.splice(index, 1);
  }

  /** @internal */
  public addConstraint(constraint: UIConstraint): void {
    if (this.destroyedInternal) {
      throw new Error(`UILayer.addConstraint: layer is destroyed`);
    }
    this.constraintRegistryInternal.push(constraint);
    this.signalConstraintAddedInternal.emit(this, constraint);
  }

  /** @internal */
  public removeConstraint(constraint: UIConstraint): void {
    const index = this.constraintRegistryInternal.indexOf(constraint);
    if (index === -1) {
      throw new Error(`UILayer.removeConstraint: constraint is not found in this layer`);
    }
    this.constraintRegistryInternal.splice(index, 1);
    this.signalConstraintRemovedInternal.emit(this, constraint);
  }

  /** @param orientation Orientation the size was chosen for */
  protected resizeInternal(width: number, height: number, orientation: UILayerOrientation): void {
    this.solverWrapperInternal.suggestVariableValue(this.wVariable, width);
    this.solverWrapperInternal.suggestVariableValue(this.hVariable, height);
    this.output.resize(width, height);

    /* Updated before the signals, so that their handlers read the new orientation and its layout */
    const orientationChanged = this.setOrientation(orientation);

    this.signalResizedInternal.emit(width, height, this);
    if (orientationChanged) {
      this.signalOrientationChangedInternal.emit(this.orientationInternal, this);
    }
  }

  /**
   * Orientation of an area under the `squareAspectRange` of the layer
   */
  protected calculateOrientation(width: number, height: number): UILayerOrientation {
    return calculateLayerOrientation(width, height, this.squareAspectRangeInternal);
  }

  /**
   * Classifies the orientation again after `squareAspectRange` changes. A subclass whose size
   * depends on the orientation resizes here.
   */
  protected refreshOrientation(): void {
    const orientation = this.calculateOrientation(this.width, this.height);
    if (this.setOrientation(orientation)) {
      this.signalOrientationChangedInternal.emit(this.orientationInternal, this);
    }
  }

  /** Sets the screen pixels per world unit, read by elements on their next render */
  protected setPixelDensity(value: number): void {
    assertValidPositiveNumber(value, "UILayer.setPixelDensity.value");
    this.pixelDensityInternal = value;
  }

  /**
   * Updates the layer for a frame. With a renderer the output is prepared before the update and
   * again before the elements are written, since update handlers may resize the layer.
   */
  private advance(deltaTime: number, renderer: WebGLRenderer | null): void {
    if (this.destroyedInternal || !isUIModeVisible(this.mode)) {
      return;
    }
    if (renderer !== null) {
      this.prepareOutput(renderer);
    }
    this.signalUpdatingInternal.emit(deltaTime, this);
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- A handler may destroy the layer
    if (this.destroyedInternal) {
      return;
    }
    if (renderer !== null) {
      this.prepareOutput(renderer);
    }
    this.signalSynchronizingInternal.emit(this);
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- A handler may destroy the layer
    if (this.destroyedInternal) {
      return;
    }
    this.signalSynchronizedInternal.emit(this);
    this.sceneWrapperInternal.flush();
  }

  /**
   * Switches the constraints over too, so that the layout is of the new orientation at once
   * @returns Whether the orientation changed
   */
  private setOrientation(value: UILayerOrientation): boolean {
    if (value === this.orientationInternal) {
      return false;
    }
    this.orientationInternal = value;
    for (const constraint of this.constraintRegistryInternal) {
      constraint.updateOrientation();
    }
    return true;
  }

  /** Whether the layer passes pointer events on to its elements */
  private acceptsInput(): boolean {
    return (
      !this.destroyedInternal && this.output.viewCamera === null && isUIModeInteractive(this.mode)
    );
  }

  /**
   * Follows the context of the renderer and tells whether the layer can use it.
   * @returns False if the layer is destroyed or the context is lost
   */
  private canUseRenderer(renderer: WebGLRenderer): boolean {
    if (this.destroyedInternal) {
      return false;
    }
    const contextMonitor = UIContextMonitor.for(renderer);
    this.bindContextMonitor(contextMonitor);
    return !contextMonitor.lost;
  }

  /** Follows the context of the renderer the layer is drawn with, or stops following with null */
  private bindContextMonitor(monitor: UIContextMonitor | null): void {
    if (monitor === this.contextMonitor) {
      return;
    }
    this.contextMonitor?.signalLost.off(this.onContextLost);
    this.contextMonitor?.signalRestored.off(this.onContextRestored);
    this.contextMonitor = monitor;
    monitor?.signalLost.on(this.onContextLost);
    monitor?.signalRestored.on(this.onContextRestored);
  }

  private readonly onContextLost = (): void => {
    this.signalContextLostInternal.emit(this);
  };

  private readonly onContextRestored = (): void => {
    this.signalContextRestoredInternal.emit(this);
  };

  /**
   * Reports required constraints the solver left out and the ones they conflict with. Throws in
   * development builds. Warns in production builds, where the layout goes on without them.
   */
  private reportConflicts(conflicts: readonly UIConstraintConflict[]): void {
    const descriptions = conflicts.map(({ constraint, opponents }) =>
      opponents.length === 0
        ? describeConstraint(constraint)
        : `${describeConstraint(constraint)} (conflicts with ${opponents.map(describeConstraint).join(", ")})`,
    );
    const message = `UILayer "${this.name}": required (P0) constraints conflict, and these are not applied: ${descriptions.join("; ")}`;
    if (process.env.NODE_ENV !== "production") {
      throw new Error(message);
    }
    // eslint-disable-next-line no-console -- The only report of a broken layout in production builds
    console.warn(message);
  }

  /**
   * Gets the output ready for the renderer before the elements are compiled or updated, with the
   * size of the layer and its pixel density, which elements rasterize at
   */
  protected abstract prepareOutput(renderer: WebGLRenderer): void;
}

/** Kind of the constraint, with its name if it has one */
function describeConstraint({ constructor, name }: UIConstraint): string {
  return name === "" ? constructor.name : `${constructor.name} "${name}"`;
}

import type { Material, Scene, WebGLRenderer } from "three";
import {
  BufferGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  OrthographicCamera,
} from "three";

import { compileObject } from "../../miscellaneous/programCompile.js";
import { UIColorOutput } from "../../miscellaneous/UIColorOutput.js";
import { UILayerOutput } from "./UILayerOutput.js";

/**
 * Scene units per layer unit along the normal of the layer, relative to its scale in the plane.
 * Elements stand apart by their depth, at most 1024, so the whole layer is at most one layer unit
 * thick.
 */
const DEPTH_SCALE = 1 / 1024;

/**
 * renderOrder of the content group. Three.js sorts objects by the renderOrder of their nearest
 * Group first, and objects outside a group count as 0, so the layer is drawn after the other
 * objects of its pass as one block and its elements keep their order.
 */
const CONTENT_RENDER_ORDER = 1;

/** Programs do not depend on the camera, so any camera compiles them */
const COMPILE_CAMERA = new OrthographicCamera();

/**
 * Geometry with no position, so three.js calls onBeforeRender of a mesh with it and draws nothing
 * for it
 */
const DRAW_HOOK_GEOMETRY = new BufferGeometry();

/** Opaque, so the hook is drawn before the transparent objects of the layer */
const DRAW_HOOK_MATERIAL = new MeshBasicMaterial({
  colorWrite: false,
  depthTest: false,
  depthWrite: false,
});

/**
 * Leaves the content of the layer in a scene of the user, which draws it with the rest of that
 * scene. The content lies in the XY plane of {@link object}, centered on its origin, facing +Z,
 * {@link worldWidth} wide.
 * @internal
 */
export class UIWorldOutput extends UILayerOutput {
  /** Object the user adds to the scene. Its transform places the layer. */
  public readonly object = new Group();

  /** Holds the content and hides it while the layer is hidden */
  private readonly shown = new Object3D();
  /**
   * Called first among the objects of the layer whenever the scene is drawn, when the world
   * matrices are final. It writes the inverse of the world matrix of the content.
   */
  private readonly drawHook = new Mesh(DRAW_HOOK_GEOMETRY, DRAW_HOOK_MATERIAL);

  private worldWidthInternal: number;
  private layerWidth = 1;
  private layerHeight = 1;

  /** @param worldWidth Width in scene units */
  constructor(worldWidth: number) {
    super(UIColorOutput.RENDERER);
    this.worldWidthInternal = worldWidth;
    this.object.add(this.shown);
    this.drawHook.frustumCulled = false;
    this.drawHook.renderOrder = Number.MIN_SAFE_INTEGER;
    this.drawHook.onBeforeRender = (): void => {
      const content = this.content;
      content.contentInverse.copy(content.content.matrixWorld).invert();
    };
  }

  /** Width in scene units */
  public get worldWidth(): number {
    return this.worldWidthInternal;
  }

  /** Height in scene units, following the aspect of the layer */
  public get worldHeight(): number {
    return (this.worldWidthInternal * this.layerHeight) / this.layerWidth;
  }

  public set worldWidth(value: number) {
    if (value !== this.worldWidthInternal) {
      this.worldWidthInternal = value;
      this.placeContent();
    }
  }

  public override setLayerVisible(visible: boolean): void {
    this.shown.visible = visible;
  }

  public override resize(width: number, height: number): void {
    this.layerWidth = width;
    this.layerHeight = height;
    this.placeContent();
  }

  /**
   * Builds the programs of the content, for the lights and fog of the scene {@link object} is
   * in, on three r158 and later
   */
  public override compile(renderer: WebGLRenderer): Material[] {
    this.content.flush();
    return compileObject(renderer, this.content.content, COMPILE_CAMERA, this.findScene());
  }

  /** The scene of the user draws the content */
  public override draw(): void {
    return;
  }

  /** Takes the content out of the object, which stays in the scene of the user, empty */
  public override destroy(): void {
    this.object.remove(this.shown);
    this.content.content.remove(this.drawHook);
  }

  protected override mount(): void {
    const group = this.content.content;
    group.renderOrder = CONTENT_RENDER_ORDER;
    group.add(this.drawHook);
    this.shown.add(group);
  }

  /** Scales the content to the size of the layer in the scene, centered on the object */
  private placeContent(): void {
    const scale = this.worldWidthInternal / this.layerWidth;
    const group = this.content.content;
    group.matrix.makeScale(scale, scale, scale * DEPTH_SCALE);
    group.matrix.setPosition(-this.worldWidthInternal / 2, -this.worldHeight / 2, 0);
    group.matrixWorldNeedsUpdate = true;
  }

  /** Scene the object is in, or null if its root is not a scene */
  private findScene(): Scene | null {
    let root = this.object as Object3D;
    while (root.parent !== null) {
      root = root.parent;
    }
    return (root as Partial<Scene>).isScene === true ? (root as Scene) : null;
  }
}

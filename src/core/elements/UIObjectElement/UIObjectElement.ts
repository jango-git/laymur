import type { Material } from "three";
import { Box3, Matrix4, Object3D } from "three";

import type { UILayer } from "../../layers/UILayer/UILayer.js";
import type { UIMask } from "../../miscellaneous/mask/UIMask.js";
import { UIMaskMaterialPatch } from "../../miscellaneous/mask/UIMaskMaterialPatch.js";
import { SHAPE_MASK_PROGRAM } from "../../miscellaneous/mask/UIShapeMask.Internal.js";
import { assertPatchable } from "../../miscellaneous/material-patch/materialPatch.js";
import { bindLayerOpacity } from "../../miscellaneous/material-patch/patchLayerOpacity.js";
import { patchSRGBOutput } from "../../miscellaneous/material-patch/patchSRGBOutput.js";
import { forEachMaterial } from "../../miscellaneous/renderables.js";
import { UIColorOutput } from "../../miscellaneous/UIColorOutput.js";
import { isUIModeVisible } from "../../miscellaneous/UIMode.js";
import { UIDrawnElement } from "../UIDrawnElement/UIDrawnElement.js";
import type {
  UIContentRect,
  UIObjectElementOptions,
  UIObjectFitMode,
} from "./UIObjectElement.Internal.js";
import {
  assertValidContentRect,
  composeContentMatrix,
  OBJECT_ELEMENT_DEFAULT_FIT_MODE,
} from "./UIObjectElement.Internal.js";

const TEMP_ELEMENT_MATRIX = new Matrix4();
const TEMP_CONTENT_MATRIX = new Matrix4();
const TEMP_BOX = new Box3();

/**
 * Three.js object of your own laid out as an element, such as a Spine skeleton or a mesh. A
 * rectangle of the object, its content rectangle, is mapped onto the element box, so
 * constraints work on the box as on any other element. The size defaults to that rectangle. The
 * object is drawn at the place of the element in the draw order and follows its mode, micro
 * transform and mask.
 *
 * The element scales the object in its XY plane only and leaves Z as it is, in layer units, so a
 * flat object is expected. A `UIWorldLayer` is at most one layer unit thick, so there the depth of
 * the object is flattened to 1/1024 of it. For a model with lighting and depth, draw it with
 * `UIScene`.
 *
 * The layer sets the renderOrder of the meshes, lines, points and sprites of the object on every
 * frame. They are drawn one after another in the order of the scene graph, so a renderOrder set
 * on them is replaced. The element takes care of their materials, on every frame and for
 * materials added later too:
 * - they follow `UILayer.opacity`, opaque materials excepted;
 * - on a layer writing `UIColorOutput.SRGB` they write sRGB color, unless they do already, see
 *   `materialsWriteSRGB`;
 * - with a mask they are clipped by it. Only a `UIShapeMask` is taken, evaluated at the
 *   vertices, so a point of `Points` is clipped as its center, and GPU-side vertex transforms,
 *   such as InstancedMesh, skinning or morphing, are not followed.
 *
 * This changes the shaders of the materials themselves, so a material the object shares with
 * another object fades, and is masked, with this element there too. Give the object materials of
 * its own. RawShaderMaterial and GLSL3 shaders cannot be changed, and an object with such a
 * material throws. Materials taken out of the object, and all of them once the element is
 * destroyed, are drawn as three.js draws them again, with no recompile.
 *
 * A layer drawn only on change, such as `UITextureLayer`, draws again when the element moves or
 * changes its mode. A change inside the object, such as an animation, needs
 * `layer.invalidate()`. The object is not disposed with the element.
 */
export class UIObjectElement<T extends Object3D = Object3D> extends UIDrawnElement {
  public readonly object: T;
  /** Whether the materials of the object write sRGB color already, see the options */
  public readonly materialsWriteSRGB: boolean;

  /** Holds the object and takes the transform of the element */
  private readonly container = new Object3D();
  private readonly maskPatch = new UIMaskMaterialPatch();
  /** Materials of the object as of the last frame, each patched by the element */
  private patchedMaterials = new Set<Material>();
  private currentMaterials = new Set<Material>();
  private readonly contentRectInternal: UIContentRect;
  private fitModeInternal: UIObjectFitMode;

  /**
   * @param object Object to show. It is added to the element and should have no parent.
   * @throws If the content rectangle has no area, or is not given for an object with no bounds,
   *   or if a material of the object cannot be patched
   */
  constructor(layer: UILayer, object: T, options: Partial<UIObjectElementOptions> = {}) {
    const contentRect = { ...(options.contentRect ?? measureObject(object)) };
    forEachMaterial(object, (material) => {
      assertPatchable(material, "UIObjectElement.constructor.object.material");
    });
    assertValidContentRect(
      contentRect,
      options.contentRect === undefined
        ? "UIObjectElement.constructor.object: bounds of the object, give options.contentRect"
        : "UIObjectElement.constructor.options.contentRect",
    );
    super(layer, {
      ...options,
      width: options.width ?? contentRect.width,
      height: options.height ?? contentRect.height,
    });

    this.object = object;
    this.materialsWriteSRGB = options.materialsWriteSRGB ?? false;
    this.contentRectInternal = contentRect;
    this.fitModeInternal = options.fitMode ?? OBJECT_ELEMENT_DEFAULT_FIT_MODE;

    this.container.matrixAutoUpdate = false;
    this.container.add(object);
    this.layer.sceneWrapper.insertOrderedObject(this.container, this.renderDepth);
  }

  /**
   * Rectangle of the object mapped onto the element box. Changing it does not resize the element,
   * so set width and height as well if the layout should follow.
   */
  public get contentRect(): Readonly<UIContentRect> {
    return this.contentRectInternal;
  }

  /** How the content rectangle is placed into the element box */
  public get fitMode(): UIObjectFitMode {
    return this.fitModeInternal;
  }

  public set contentRect(value: UIContentRect) {
    this.assertNotDestroyed("UIObjectElement.contentRect");
    assertValidContentRect(value, "UIObjectElement.contentRect");
    this.contentRectInternal.x = value.x;
    this.contentRectInternal.y = value.y;
    this.contentRectInternal.width = value.width;
    this.contentRectInternal.height = value.height;
  }

  public set fitMode(value: UIObjectFitMode) {
    this.assertNotDestroyed("UIObjectElement.fitMode");
    this.fitModeInternal = value;
  }

  /** Removes the object from the element and draws its materials as three.js does again */
  protected override destroyInternal(): void {
    for (const material of this.patchedMaterials) {
      this.releaseMaterial(material);
    }
    this.patchedMaterials.clear();
    this.maskPatch.destroy();
    this.layer.sceneWrapper.removeOrderedObject(this.container);
    this.container.remove(this.object);
    super.destroyInternal();
  }

  /** Brings the object up to the state of the element: visibility, depth, placement and materials */
  protected override onSynchronize(): void {
    const visible = isUIModeVisible(this.mode);
    if (this.container.visible !== visible) {
      this.container.visible = visible;
      this.layer.invalidate();
    }
    this.layer.sceneWrapper.setOrderedObjectDepth(this.container, this.renderDepth);

    const elementMatrix = this.computeVisualTransform(true, TEMP_ELEMENT_MATRIX, this.renderDepth);
    const contentMatrix = composeContentMatrix(
      TEMP_CONTENT_MATRIX,
      this.contentRectInternal,
      this.fitModeInternal,
      this.width,
      this.height,
    );
    elementMatrix.multiply(contentMatrix);
    if (!elementMatrix.equals(this.container.matrix)) {
      this.container.matrix.copy(elementMatrix);
      this.container.matrixWorldNeedsUpdate = true;
      this.layer.invalidate();
    }

    this.patchMaterials();
  }

  /** Also throws for a mask other than a `UIShapeMask`, which materials cannot follow */
  protected override assertValidMask(mask: UIMask, subject: string): void {
    super.assertValidMask(mask, subject);
    if (mask.program.name !== SHAPE_MASK_PROGRAM.name) {
      throw new Error(`${subject}: an object element takes only a UIShapeMask`);
    }
  }

  /**
   * Brings the object up to the state of the element before the programs are built. An object
   * that creates its meshes on its first frame overrides it to create them first, for the
   * current state and without advancing in time, then calls it.
   */
  protected override onCompile(): void {
    this.onSynchronize();
  }

  /** Patches every material of the object and releases those taken out of it */
  private patchMaterials(): void {
    const sceneWrapper = this.layer.sceneWrapper;
    const opacity = sceneWrapper.planeOutput.opacity;
    const srgbOutput = sceneWrapper.colorOutput === UIColorOutput.SRGB && !this.materialsWriteSRGB;
    const mask = this.mask;
    const current = this.currentMaterials;
    forEachMaterial(this.object, (material) => {
      if (current.has(material)) {
        return;
      }
      current.add(material);
      bindLayerOpacity(material, opacity);
      patchSRGBOutput(material, srgbOutput);
      if (mask !== null) {
        this.maskPatch.apply(material);
      }
    });
    for (const material of this.patchedMaterials) {
      if (!current.has(material)) {
        this.releaseMaterial(material);
      }
    }
    this.currentMaterials = this.patchedMaterials;
    this.currentMaterials.clear();
    this.patchedMaterials = current;
    this.maskPatch.update(mask);
  }

  /** Draws a material as three.js does again */
  private releaseMaterial(material: Material): void {
    bindLayerOpacity(material, null);
    patchSRGBOutput(material, false);
    this.maskPatch.remove(material);
  }
}
/** Bounds of an object in its XY plane, in its own units, with its current pose */
function measureObject(object: Object3D): UIContentRect {
  object.updateMatrixWorld(true);
  TEMP_BOX.setFromObject(object);
  return {
    x: TEMP_BOX.min.x,
    y: TEMP_BOX.min.y,
    width: TEMP_BOX.max.x - TEMP_BOX.min.x,
    height: TEMP_BOX.max.y - TEMP_BOX.min.y,
  };
}

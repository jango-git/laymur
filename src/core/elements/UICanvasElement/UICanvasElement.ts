import type { UILayer } from "../../layers/UILayer/UILayer.js";
import type { UICanvasRenderingContext2D } from "../../miscellaneous/canvas.js";
import type { UICanvasAtlas } from "../../miscellaneous/canvas-atlas/UICanvasAtlas.js";
import { calculateRasterScale } from "../../miscellaneous/canvas-surface/rasterSize.js";
import type {
  UICanvasContent,
  UICanvasPlace,
} from "../../miscellaneous/canvas-surface/UICanvasPlace.js";
import { UICanvasSurface } from "../../miscellaneous/canvas-surface/UICanvasSurface.js";
import type { UIColorConfig } from "../../miscellaneous/color/UIColor.Internal.js";
import { UIColor } from "../../miscellaneous/color/UIColor.js";
import source from "../../shaders/UIImage.js";
import { UIElement } from "../UIElement/UIElement.js";
import type { UICanvasElementOptions } from "./UICanvasElement.Internal.js";
import { CANVAS_ELEMENT_DEFAULT_FREQUENT_REDRAW } from "./UICanvasElement.Internal.js";

/**
 * Element showing content drawn on a canvas. The content is drawn in content units and
 * rasterized at the size the element takes on the screen, so it stays sharp when constraints
 * enlarge the element and on high-DPI screens. The canvas is drawn again when the content changes
 * or when the needed raster scale crosses a step. Micro transforms and the tint do not redraw it.
 */
export abstract class UICanvasElement extends UIElement {
  /** Textures the element shares with others, null if it has a texture of its own */
  public readonly atlas: UICanvasAtlas | null;

  /**
   * Whether the canvas is kept in main memory and drawn by the CPU. Uploading such a canvas does
   * not wait for the GPU, which on phones takes longer than drawing a small text. The browser
   * fixes this when the canvas is created, so it is set only by the constructor option.
   */
  public readonly frequentRedraw: boolean;

  /** Where the drawn content is kept */
  private readonly place: UICanvasPlace;
  private readonly canvasContent: UICanvasContent;
  private readonly colorInternal: UIColor;
  private appliedColorVersion = 0;
  /** Raster scale the canvas holds, NaN before the first drawing */
  private rasterScale = Number.NaN;
  /** Pixel density of the layer the raster scale was calculated for */
  private rasterPixelDensity = Number.NaN;

  /** Width of the content in content units */
  protected abstract readonly contentWidth: number;
  /** Height of the content in content units */
  protected abstract readonly contentHeight: number;

  /**
   * @param subject Name of the subclass constructor, used in errors
   * @throws If the browser gives no 2D context
   */
  constructor(layer: UILayer, subject: string, options?: Partial<UICanvasElementOptions>) {
    const frequentRedraw = options?.frequentRedraw ?? CANVAS_ELEMENT_DEFAULT_FREQUENT_REDRAW;
    const atlas = options?.atlas ?? null;
    const place =
      atlas?.createPlace(layer, subject, frequentRedraw) ??
      new UICanvasSurface(subject, frequentRedraw);
    const color = new UIColor(options?.color);

    super(
      layer,
      source,
      {
        texture: place.texture,
        textureTransform: place.textureTransform,
        color,
      },
      options,
    );

    this.atlas = atlas;
    this.frequentRedraw = frequentRedraw;
    this.place = place;
    this.canvasContent = {
      draw: (context): void => {
        this.drawContent(context);
      },
      onPlaceChanged: (): void => {
        this.sceneWrapper.setProperties(this.planeHandler, {
          texture: place.texture,
          textureTransform: place.textureTransform,
        });
      },
    };
    this.colorInternal = color;
    this.applyColorAlpha(color.a);
  }

  /** Multiplicative tint. Alpha channel controls opacity. */
  public get color(): UIColor {
    return this.colorInternal;
  }

  public set color(value: UIColorConfig) {
    this.colorInternal.set(value);
  }

  /** Frees the texture, or the part of a shared one */
  protected override destroyInternal(): void {
    this.place.destroy();
    super.destroyInternal();
  }

  protected override onSynchronize(): void {
    const layoutChanged = this.consumeLayoutChange();
    const contentChanged = this.updateContent(layoutChanged);
    const pixelDensity = this.layer.pixelDensity;

    if (contentChanged || layoutChanged || pixelDensity !== this.rasterPixelDensity) {
      this.rasterPixelDensity = pixelDensity;
      const width = this.contentWidth;
      const height = this.contentHeight;
      const rasterScale = calculateRasterScale(
        width,
        height,
        pixelDensity * Math.max(this.width / width, this.height / height),
      );
      if (contentChanged || rasterScale !== this.rasterScale) {
        this.rasterScale = rasterScale;
        this.place.redraw(this.canvasContent, width, height, rasterScale);
      }
    }

    if (this.colorInternal.version !== this.appliedColorVersion) {
      this.sceneWrapper.setProperties(this.planeHandler, { color: this.colorInternal });
      this.appliedColorVersion = this.colorInternal.version;
      this.applyColorAlpha(this.colorInternal.a);
    }

    super.onSynchronize();
  }

  /**
   * Brings the content up to date before a frame.
   * @param layoutChanged Whether the solver changed the layout since the last frame
   * @returns True when the content changed and has to be drawn again
   */
  protected abstract updateContent(layoutChanged: boolean): boolean;

  /**
   * Draws the content on the cleared canvas. The context transform maps content units onto the
   * canvas.
   */
  protected abstract drawContent(context: UICanvasRenderingContext2D): void;
}

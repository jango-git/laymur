import {
  CanvasTexture,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from "three";

import type { DebugColor } from "./UIDebugBuffer.js";
import { UIDebugBuffer } from "./UIDebugBuffer.js";

/** Characters of the atlas: printable ASCII, then a solid cell for the backgrounds, 6 rows */
const FIRST_CHARACTER = 32;
const CHARACTER_COUNT = 95;
const SOLID_CELL = CHARACTER_COUNT;
const ATLAS_COLUMNS = 16;
const CELL_WIDTH = 32;
const CELL_HEIGHT = 40;
/** Power of two above the rows, for WebGL1 */
const ATLAS_HEIGHT = 256;
const ATLAS_FONT = "32px monospace";

/** Height of a glyph cell in layer units */
const GLYPH_HEIGHT = 18;
/** Width of a glyph cell in layer units, following the aspect of a cell */
const GLYPH_WIDTH = (GLYPH_HEIGHT * CELL_WIDTH) / CELL_HEIGHT;
/** Distance between the glyphs of a label in layer units, the advance of a monospace font */
const GLYPH_ADVANCE = GLYPH_HEIGHT * 0.6;
/** Room around the text of a label in layer units */
const LABEL_PADDING = 4;

/** Center, offset, size, rotation, uv rectangle and color of a quad */
const QUAD_STRIDE = 16;
const INITIAL_CAPACITY = 256;

const BACKGROUND_COLOR: DebugColor = { x: 0, y: 0, z: 0, w: 0.8 };

let atlas: CanvasTexture | null = null;

/** Atlas of white glyphs on transparent cells, drawn once and shared by every overlay */
function getAtlas(): CanvasTexture {
  if (atlas !== null) {
    return atlas;
  }
  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_COLUMNS * CELL_WIDTH;
  canvas.height = ATLAS_HEIGHT;
  const context = canvas.getContext("2d");
  if (context === null) {
    throw new Error("UIDebugLabels.getAtlas: failed to get 2D context for the glyph atlas");
  }
  context.fillStyle = "#ffffff";
  context.font = ATLAS_FONT;
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (let index = 0; index < CHARACTER_COUNT; index++) {
    const x = (index % ATLAS_COLUMNS) * CELL_WIDTH;
    const y = Math.floor(index / ATLAS_COLUMNS) * CELL_HEIGHT;
    context.fillText(
      String.fromCharCode(FIRST_CHARACTER + index),
      x + CELL_WIDTH / 2,
      y + CELL_HEIGHT / 2,
    );
  }
  context.fillRect(
    (SOLID_CELL % ATLAS_COLUMNS) * CELL_WIDTH,
    Math.floor(SOLID_CELL / ATLAS_COLUMNS) * CELL_HEIGHT,
    CELL_WIDTH,
    CELL_HEIGHT,
  );
  atlas = new CanvasTexture(canvas);
  atlas.generateMipmaps = false;
  atlas.minFilter = LinearFilter;
  atlas.magFilter = LinearFilter;
  return atlas;
}

const vertexShader = /* glsl */ `
attribute vec3 instanceCenter;
attribute vec4 instanceShape;
attribute float instanceRotation;
attribute vec4 instanceUv;
attribute vec4 instanceColor;

varying vec2 laymurUv;
varying vec4 laymurColor;

void main() {
    vec2 local = instanceShape.xy + position.xy * instanceShape.zw;
    float cosine = cos(instanceRotation);
    float sine = sin(instanceRotation);
    vec2 rotated = vec2(local.x * cosine - local.y * sine, local.x * sine + local.y * cosine);
    vec3 point = vec3(instanceCenter.xy + rotated, instanceCenter.z);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 1.0);
    laymurUv = mix(instanceUv.xy, instanceUv.zw, uv);
    laymurColor = instanceColor;
}
`;

const fragmentShader = /* glsl */ `
uniform sampler2D atlas;

varying vec2 laymurUv;
varying vec4 laymurColor;

void main() {
    gl_FragColor = vec4(laymurColor.rgb, laymurColor.a * texture2D(atlas, laymurUv).a);
    #include <colorspace_fragment>
}
`;

/**
 * Text labels of a debug overlay, drawn in one draw call with a quad per glyph and per
 * background, cut from an atlas of glyphs drawn once. Labels lie in the plane of the layer, in layer units.
 * Characters outside printable ASCII show as "?".
 * @internal
 */
export class UIDebugLabels {
  public readonly object: Mesh;
  public readonly material: ShaderMaterial;
  private readonly buffer = new UIDebugBuffer(QUAD_STRIDE, INITIAL_CAPACITY);
  private readonly geometry = new InstancedBufferGeometry();
  private boundArray: Float32Array | null = null;
  private interleaved: InstancedInterleavedBuffer | null = null;

  constructor(renderOrder: number) {
    const quad = new PlaneGeometry(1, 1);
    this.geometry.index = quad.index;
    this.geometry.setAttribute("position", quad.getAttribute("position"));
    this.geometry.setAttribute("uv", quad.getAttribute("uv"));
    this.material = new ShaderMaterial({
      uniforms: { atlas: { value: getAtlas() } },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.object = new Mesh(this.geometry, this.material);
    this.object.renderOrder = renderOrder;
    this.object.frustumCulled = false;
    this.bindBuffer();
  }

  public begin(): void {
    this.buffer.begin();
  }

  /**
   * Adds a label on a dark background
   * @param x Horizontal center in layer coordinates
   * @param y Vertical center in layer coordinates
   * @param z Depth in layer units
   * @param rotation Counterclockwise turn in radians
   * @param color Linear color of the text
   */
  public add(
    text: string,
    x: number,
    y: number,
    z: number,
    rotation: number,
    color: DebugColor,
  ): void {
    const width = text.length * GLYPH_ADVANCE;
    this.addQuad(
      x,
      y,
      z,
      0,
      0,
      width + LABEL_PADDING * 2,
      GLYPH_HEIGHT + LABEL_PADDING * 2,
      rotation,
      SOLID_CELL,
      BACKGROUND_COLOR,
    );
    for (let index = 0; index < text.length; index++) {
      const code = text.charCodeAt(index) - FIRST_CHARACTER;
      const cell = code >= 0 && code < CHARACTER_COUNT ? code : "?".charCodeAt(0) - FIRST_CHARACTER;
      this.addQuad(
        x,
        y,
        z,
        (index + 0.5) * GLYPH_ADVANCE - width / 2,
        0,
        GLYPH_WIDTH,
        GLYPH_HEIGHT,
        rotation,
        cell,
        color,
      );
    }
  }

  /** Ends a frame, uploads the labels if they changed and returns whether they did */
  public end(): boolean {
    if (!this.buffer.end()) {
      return false;
    }
    this.bindBuffer();
    (this.interleaved as InstancedInterleavedBuffer).needsUpdate = true;
    this.geometry.instanceCount = this.buffer.instanceCount;
    this.object.visible = this.buffer.instanceCount > 0;
    return true;
  }

  /** Frees the batch. The atlas stays for other overlays. */
  public destroy(): void {
    this.geometry.dispose();
    this.material.dispose();
  }

  private addQuad(
    x: number,
    y: number,
    z: number,
    offsetX: number,
    offsetY: number,
    width: number,
    height: number,
    rotation: number,
    cell: number,
    color: DebugColor,
  ): void {
    const buffer = this.buffer;
    const index = buffer.add();
    const column = cell % ATLAS_COLUMNS;
    const row = Math.floor(cell / ATLAS_COLUMNS);
    const atlasWidth = ATLAS_COLUMNS * CELL_WIDTH;
    const atlasHeight = ATLAS_HEIGHT;
    const inset = cell === SOLID_CELL ? 0.5 : 0;
    buffer.write(index, x);
    buffer.write(index + 1, y);
    buffer.write(index + 2, z);
    buffer.write(index + 3, offsetX);
    buffer.write(index + 4, offsetY);
    buffer.write(index + 5, width);
    buffer.write(index + 6, height);
    buffer.write(index + 7, rotation);
    buffer.write(index + 8, (column * CELL_WIDTH + inset) / atlasWidth);
    buffer.write(index + 9, 1 - ((row + 1) * CELL_HEIGHT - inset) / atlasHeight);
    buffer.write(index + 10, ((column + 1) * CELL_WIDTH - inset) / atlasWidth);
    buffer.write(index + 11, 1 - (row * CELL_HEIGHT + inset) / atlasHeight);
    buffer.write(index + 12, color.x);
    buffer.write(index + 13, color.y);
    buffer.write(index + 14, color.z);
    buffer.write(index + 15, color.w);
  }

  /** Points the attributes at the array of the buffer, a new one after it grew */
  private bindBuffer(): void {
    const array = this.buffer.array;
    if (array === this.boundArray) {
      return;
    }
    this.boundArray = array;
    const interleaved = new InstancedInterleavedBuffer(array, QUAD_STRIDE, 1);
    this.interleaved = interleaved;
    const geometry = this.geometry;
    geometry.setAttribute("instanceCenter", new InterleavedBufferAttribute(interleaved, 3, 0));
    geometry.setAttribute("instanceShape", new InterleavedBufferAttribute(interleaved, 4, 3));
    geometry.setAttribute("instanceRotation", new InterleavedBufferAttribute(interleaved, 1, 7));
    geometry.setAttribute("instanceUv", new InterleavedBufferAttribute(interleaved, 4, 8));
    geometry.setAttribute("instanceColor", new InterleavedBufferAttribute(interleaved, 4, 12));
  }
}

<p align="center">
  <img src="./assets/logotype.png" width="200" alt="Laymur logo"><br/>
  <h1 align="center">Laymur</h1>
  <p align="center">
    Constraint-based UI library for Three.js.<br/>
    Primarily built for mobile advertisements (playable ads).
  </p>
</p>
<p align="center">
  <a href="https://www.npmjs.com/package/laymur"><img src="https://img.shields.io/npm/v/laymur.svg" alt="npm version"></a>
  <a href="https://opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="License: MIT"></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-%5E5.8.0-blue" alt="TypeScript"></a>
  <a href="https://threejs.org/"><img src="https://img.shields.io/badge/Three.js-0.157.0--0.187.0-green" alt="Three.js"></a>
</p>

## Features

- **Cassowary solver** - constraint-based layouts via `@lume/kiwi`
- **Orientation-aware** - define portrait, landscape and optional square rules in one layout, solver toggles automatically
- **Micro-transforms** - transforms (scale, rotation, offset) that bypass the solver; input follows them
- **Masks** - shader masks from analytic shapes (rectangle, rounded rectangle, ellipse) or from textures and atlas frames, with soft edges
- **Text effects** - gradient fills, stacked outlines, shadows and glows, drawn at screen resolution
- **Color adjustment** - per-element hue/saturation/lightness and additive blend mode
- **Resize policies** - Cover, Fit, FixedHeight, FixedWidth, Cross strategies
- **Layers in the scene** - a layer drawn into a texture for any mesh, or straight into the 3D scene among its objects, with input from the page
- **Three.js objects as elements** - meshes and skeletons of your own laid out by constraints, ordered and masked with the other elements
- **Modular particles** - separate `laymur/particles` entry point, import only if needed
- **Debug overlay** - separate `laymur/debug` entry point, constraint visualization

## Installation

```bash
npm install laymur
```

Peer Dependencies:

- `three` (>=0.157.0 <0.188.0)
- `@lume/kiwi` (^0.4.4)
- `ferrsign` (^0.0.4)
- `fast-simplex-noise` (^4.0.0) - only required when using `laymur/particles`

### Development checks

Laymur validates arguments (finite numbers, ranges, destroyed objects) unless
`process.env.NODE_ENV` is `"production"`. A bundler replaces that expression with a string, and
the minifier then removes the checks from the production build:

- Vite and webpack set it for you (`"production"` in production builds).
- esbuild: `--define:process.env.NODE_ENV='"production"'`.
- Rollup: `@rollup/plugin-replace` with `"process.env.NODE_ENV": JSON.stringify("production")`.

Without a bundler (an import map, a CDN), `process` does not exist: define it before importing
laymur.

```html
<script>
  globalThis.process = { env: { NODE_ENV: "development" } }; // or "production"
</script>
```

### Private members

The published code prefixes the names of class members outside the API with `_private_`, for
example `_private_versionInternal`. A minifier does not shorten property names unless told which
ones are safe, so give it the prefix:

- terser: `mangle: { properties: { regex: /^_private_/ } }`
- esbuild: `--mangle-props=^_private_`

With the rule the minified library is about 28% smaller than without it. The type declarations
keep the names of the sources.

## Core Concepts

### 1. Layers & Elements

All UI elements attach to a layer. The kinds of layer differ only in where they draw:

| Layer             | Draws                                                             |
| ----------------- | ----------------------------------------------------------------- |
| `UIViewportLayer` | onto the canvas, over the scene, with the input of the page       |
| `UITextureLayer`  | into a texture, see [Texture layers](#texture-layers)             |
| `UIWorldLayer`    | straight into a scene of yours, see [World layers](#world-layers) |

```typescript
import { UIViewportLayer, UIImage, UIMode, UIResizePolicyFixedHeight } from "laymur";

const layer = new UIViewportLayer({
  name: "MainHUD",
  mode: UIMode.VISIBLE,
  resizePolicy: new UIResizePolicyFixedHeight(1080, 1920),
});
```

The layer covers the whole window by default. For a canvas that does not fill the window (an editor preview, a page with margins), pass the area it covers; the layer then takes its size and the origin of input positions from that element:

```typescript
import { UIElementViewport, UIViewportLayer } from "laymur";

const viewport = new UIElementViewport(renderer.domElement);
const layer = new UIViewportLayer({ viewport });
// The viewport belongs to the caller and may serve several layers: destroy it after them
```

A layer is landscape when wider than high, and portrait otherwise. It is square only when given the aspects, width divided by height, it counts as square:

```typescript
const layer = new UIViewportLayer({
  squareAspectRange: { min: 0.8, max: 1.25 },
  resizePolicy: new UIResizePolicyFixedHeight(1080, 1920, 1440),
});
```

Inside the range, constraints for only landscape or only portrait are disabled, so the layout needs rules for the square orientation. Resize policies take an optional square target, and without it a square layer is scaled like a portrait one.

Each frame `render` fires `signalUpdating` with the time since the previous frame, then `signalSynchronizing`, then `signalPreparing` with the renderer, and then draws. A hidden layer fires none of them.

- State changes on `signalUpdating`, and elements write it into the scene on `signalSynchronizing`, so a change made by any handler is drawn on the same frame.
- An object of your own drawn with the layer catches up on `signalSynchronizing`.
- Work that needs the renderer, such as drawing into a render target an element shows, goes to `signalPreparing`.
- `update(deltaTime)` fires the first two signals without drawing and without a renderer.

Every layer fires `signalPointerPressed`, `signalPointerMoved`, `signalPointerReleased` and `signalPointerCancelled` for each pointer event it takes, in layer coordinates and before its elements see it. Events from the page and from the pointer methods count alike. A cancel carries the last position the layer saw.

A layer drawn into a render target, as by a postprocessing composer, writes linear color there by default, as three.js materials do, and the composer converts it. For a render target your code shows without conversion, pass `colorOutput: UIColorOutput.SRGB`. The layer then writes sRGB color, and three.js objects of your own drawn on it go into a [`UIObjectElement`](#threejs-objects-as-elements), which makes their materials write sRGB color too.

#### Texture layers

`UITextureLayer` is drawn into a texture rather than onto the canvas, to show the layer in the scene: on `UILayerPlane`, or on any mesh with uv coordinates through `UITextureLayerMaterial`. Its size is given in layer units, and the plane width in scene units.

```typescript
import { UIImage, UILayerPlane, UITextureLayer } from "laymur";

const panel = new UITextureLayer({ width: 800, height: 600, pixelsPerUnit: 1 });
const plane = new UILayerPlane(panel, { width: 2 });
scene.add(plane);
new UIImage(panel, buttonTexture);

// Every frame, before the scene
panel.render(renderer, deltaTime);
renderer.render(scene, camera);
```

The layer takes no input by itself. On a `UILayerPlane`, [`UIScenePointerInput`](#pointer-input-in-the-scene) passes it the pointer events of the page. To let the scene decide what reaches the layer and what covers it, raycast the scene and pass the hits on in layer coordinates, with the pointer methods every layer has:

```typescript
window.addEventListener("pointerdown", (event) => {
  const hit = raycastScene(event); // your raycast, against plane and whatever may cover it
  if (hit?.object === plane && hit.uv) {
    const { x, y } = panel.projectUV(hit.uv);
    panel.pressPointer(x, y, event.pointerId);
  }
});
```

- Moves and releases go to `movePointer(x, y, identifier, pressed)` and `releasePointer(x, y, identifier, hovering)`. A drag that leaves the plane keeps its position from `plane.intersectRay(ray)`, the intersection with the infinite plane of the layer.
- Call `cancelPointer(identifier)` when a hovering pointer leaves the layer, so that the element under it stops being hovered, and `cancelPointers()` when the window loses focus.
- The texture is drawn again only on a frame its content changed: anything changed through elements, `sceneWrapper` and the textures of elements, video textures included. Call `invalidate()` for content laymur does not see change, such as a render target your code draws into, shown by a `UIImage`.
- `pixelsPerUnit` sets the texture resolution and the density text is rasterized at. Seen up close or at a slant, raise it or `anisotropy`. Mipmaps are built on WebGL2, and on WebGL1 only for power-of-two texture sizes.
- The texture holds what the layer would leave on an sRGB canvas, and on such a canvas a plane facing the camera shows it unchanged. In a scene drawn into a linear render target for postprocessing, semi-transparent edges come out slightly different from a viewport layer, since the layer blends them in sRGB.
- A hidden or destroyed layer hides its material, whatever `visible` of the material is set to. `plane.destroy()` frees the plane and `material.dispose()` the program of the material, before or after the layer is destroyed.
- Drawn into a linear render target, the material decodes the texture to linear color.

#### World layers

`UIWorldLayer` draws its elements straight into a scene of yours, with no texture. The layer lies in the XY plane of `object`, centered on its origin and facing +Z. It is `worldWidth` scene units wide, and the height follows the aspect of the layer.

```typescript
import { UIImage, UIScenePointerInput, UIWorldLayer } from "laymur";

const panel = new UIWorldLayer({ width: 800, height: 600, worldWidth: 2 });
panel.object.position.set(0, 1.5, -3);
scene.add(panel.object);
new UIImage(panel, buttonTexture);
new UIScenePointerInput(panel, camera, renderer.domElement);

// Every frame, before the scene
panel.render(renderer, deltaTime);
renderer.render(scene, camera);
```

It differs from a `UITextureLayer` on a `UILayerPlane` in how it meets the scene:

|               | `UITextureLayer` on `UILayerPlane`                            | `UIWorldLayer`                                          |
| ------------- | ------------------------------------------------------------- | ------------------------------------------------------- |
| Scene objects | stand in front of or behind the whole layer                   | can stand between its elements                          |
| Layer bounds  | clip the elements                                             | clip nothing                                            |
| Seen up close | at the texture resolution, `pixelsPerUnit` and `anisotropy`   | images at their own resolution, text at `pixelsPerUnit` |
| Cost          | one more pass, redrawn only on change, and the texture memory | no pass and no texture                                  |

- The elements stand apart along the normal of the plane by their draw order, in a slab at most one layer unit thick. A scene object inside the slab cuts through the layer.
- The layer is drawn as one block, after the transparent objects of the scene that are outside a `Group` or in a `Group` with a `renderOrder` below 1. It is depth-tested against the scene without writing depth. A transparent object in front of the layer that does not write depth covers it only inside a `Group` whose `renderOrder` is 2 or more.
- A hidden layer leaves its content out of the scene draw.
- `pixelsPerUnit` sets the density text and canvas-drawn elements are rasterized at.
- Without `UIScenePointerInput`, pass the hits of your own raycast on with the pointer methods, in layer coordinates from `intersectRay(ray)`.

#### Pointer input in the scene

`UIScenePointerInput` passes the pointer events of the page to a layer shown in the scene: a `UIWorldLayer`, or a `UITextureLayer` given through its `UILayerPlane`. Each event is cast from the camera through the element the scene is drawn into, onto the infinite plane of the layer.

```typescript
const input = new UIScenePointerInput(plane, camera, renderer.domElement);
input.camera = otherCamera;
input.destroy();
```

- Presses outside the element are ignored. A pressed pointer is followed anywhere on the page, so a drag that leaves the layer or the element keeps its pointer.
- Objects of the scene in front of the layer do not stop the events. To test them, raycast the scene yourself instead and pass the hits on with the pointer methods.
- A hovering pointer that leaves the element or the plane, and a release off the plane, cancel the pointer. A window losing focus cancels all of them.
- `destroy()` stops listening and cancels the pointers of the layer. The input stops by itself once the layer or the plane is destroyed.

#### Layer opacity

`opacity`, from 0 to 1, fades a layer of any kind. It scales the alpha of each element on its own, so where elements overlap the lower ones show through.

```typescript
layer.opacity = 0.5;

// A texture layer faded as a whole: overlapping elements do not show through
plane.material.opacity = 0.5;
```

- Elements with `UITransparencyMode.HASH` are drawn without blending, so they fade dithered.
- The materials of a `UIObjectElement` follow `opacity`, opaque materials excepted. Changing it builds no program.
- Objects of your own added through `sceneWrapper` do not follow it. Read `sceneWrapper.opacity` to fade them.

#### Three.js objects as elements

`UIObjectElement` lays out a three.js object of your own, such as a mesh or a Spine skeleton, as an element. A rectangle of the object, its content rectangle, is mapped onto the element box, so constraints work on the box as on any other element.

```typescript
import { UIObjectElement, UIObjectFitMode, UIWidthConstraint } from "laymur";

const badge = new UIObjectElement(layer, mesh, { fitMode: UIObjectFitMode.CONTAIN });
new UIWidthConstraint(badge, { width: 200 });
```

- The content rectangle defaults to the bounds of the object in its XY plane when the element is created, and so does the size of the element. `STRETCH` fills the box along each axis, and `CONTAIN` keeps the proportions and centers the rectangle.
- The object is scaled in its XY plane only, and its Z stays in layer units, so a flat object is expected. A `UIWorldLayer` is at most one layer unit thick, so there the depth of the object is flattened to 1/1024. For a model with lighting and depth, draw it in a `UIScene`.
- The object is drawn at the place of the element in the draw order, and follows its mode, micro, mask and the [layer opacity](#layer-opacity). Its meshes, lines, points and sprites are drawn one after another in the order of the scene graph, and a `renderOrder` set on them is replaced.
- Its materials write sRGB color on a layer writing sRGB color, and are clipped by a `UIShapeMask`, materials added later included. Materials that write sRGB color already, as those of Spine skeletons do, take `materialsWriteSRGB: true`. A texture mask, a RawShaderMaterial and a GLSL3 shader throw.
- This changes the shaders of the materials themselves. A material shared with another object fades and is masked there too, so give the object materials of its own. A material taken out of the object, and every material once the element is destroyed, is drawn as three.js draws it.
- A layer drawn only on change draws again when the element moves or changes its mode. A change inside the object, such as an animation, needs `layer.invalidate()`.
- The object is not disposed with the element.

### 2. Constraint System

Cassowary-based constraint solver. Supports priorities, element relationships, orientation-specific rules, and inequality relations.

```typescript
import {
  UIHorizontalDistanceConstraint,
  UIVerticalProportionConstraint,
  UIAspectConstraint,
  UIOrientation,
  UIPriority,
  UIRelation,
} from "laymur";

// Lock aspect ratio
new UIAspectConstraint(element);

// Position relative to layer center
new UIHorizontalDistanceConstraint(layer, element, {
  anchorA: 0.5,
  anchorB: 0.5,
});

// Size as proportion of layer, landscape only
new UIVerticalProportionConstraint(layer, element, {
  proportion: 0.4,
  orientation: UIOrientation.HORIZONTAL,
  priority: UIPriority.P1,
});

// Portrait and square
new UIVerticalProportionConstraint(layer, element, {
  proportion: 0.3,
  orientation: UIOrientation.VERTICAL | UIOrientation.SQUARE,
});

// Max width constraint
new UIHorizontalProportionConstraint(layer, element, {
  proportion: 0.8,
  relation: UIRelation.LESS_THAN,
});
```

### 3. Micro-transforms

For animations, use `.micro` - updates visual matrix without triggering the solver.

```typescript
element.micro.scaleX = Math.sin(Date.now() * 0.001) + 1;
element.micro.rotation += 0.01;
```

Input follows micro-transforms: a moved, rotated or scaled element is hit where it is drawn. Turn it off for effects where the hit area should stay put, such as shrinking a button while it is pressed:

```typescript
button.micro.affectsInput = false;
```

### 4. Masks

A mask follows the rectangle of a source element or of the layer, so it is laid out with constraints. Masks are computed in the shader, so masked elements keep batching together and no stencil buffer is needed. One mask serves any number of elements of the layer of its source, through their `mask` property, and lives as long as its source. `UIShapeMask` cuts an analytic shape, `UITextureMask` takes the shape from a texture.

```typescript
import { UIDummy, UIMaskShape, UIShapeMask } from "laymur";

// Scroll view: content moves, the viewport stays
const viewport = new UIDummy(layer);
const mask = new UIShapeMask(viewport, { radius: 24, softness: 8, padding: 10 });
for (const item of items) {
  item.mask = mask;
}

// Round avatar
avatar.mask = new UIShapeMask(avatarFrame, { shape: UIMaskShape.ELLIPSE, softness: 2 });

// Tutorial spotlight: taps inside the hole reach the button below the overlay
dimOverlay.mask = new UIShapeMask(ctaButton, {
  shape: UIMaskShape.ELLIPSE,
  inverted: true,
  softness: 40,
});
```

A shape mask also clips input, unless created with `clipInput: false`. Particles are not clipped. A shape mask on a [`UIObjectElement`](#threejs-objects-as-elements) clips the materials of its object.

`UITextureMask` stretches a texture or an atlas frame over the source rectangle the way a `UIImage` of the source size would draw it, and follows the micro transform of the source, rotation and mirroring included. It reads one channel, alpha by default. `threshold` and `softness` remap the mask values. By default the values are taken as they are, and with `softness: 0` the mask cuts at the threshold.

```typescript
import { UIAnimatedImage, UITextureMask } from "laymur";

const lightning = new UIAnimatedImage(layer, lightningFrames, { playByDefault: true });
const mask = new UITextureMask(lightning, lightningMaskFrames[0]);
glow.mask = mask;

// The mask frame changes on the frame the animation does
lightning.signalFrameChanged.on((frameIndex) => {
  mask.texture.set(lightningMaskFrames[frameIndex]);
});
```

- Elements masked by frames of one texture batch together, and a frame change only updates their instance data. A mask texture of its own puts an element into a batch of its own.
- Nothing outside the frame is read, so atlas neighbours do not leak in. Bilinear filtering still reaches half a texel past the frame edge, so mask frames need the usual atlas padding or extrusion.
- The red, green and blue channels of an sRGB texture are decoded only where the hardware supports sRGB. A mask in those channels belongs in a texture without a color space. Alpha is never decoded.
- Texture masks do not clip input, and a `UIObjectElement` does not take them.

### 5. Color Adjustment

Every element supports per-element color tweaks that run in the shader, independent of the layout solver.

```typescript
import { UIBlendMode } from "laymur";

element.hue = 180; // hue shift in degrees
element.saturation = 0.5; // multiplier (1 = unchanged, 0 = grayscale)
element.lightness = 0.1; // offset (0 = unchanged)

// Additive blending (light accumulation), only affects BLEND transparency
element.blendMode = UIBlendMode.ADDITIVE;
```

### 6. Text and Graphics

`UIText` and `UIGraphics` draw on a canvas. Both redraw it at the size the element takes on the
screen, so they stay sharp on high-DPI screens and when constraints enlarge them.

```typescript
import { UIGraphics, UILinearGradient, UIText } from "laymur";

const title = new UIText(layer, "WELL DONE!", {
  commonStyle: {
    fontSize: 64,
    fontWeight: "bold",
    color: new UILinearGradient([
      { offset: 0, color: "#fff6b0" },
      { offset: 1, color: "#ff7a00" },
    ]),
    strokes: [
      { paint: "#7a2a00", thickness: 4 },
      { paint: "#ffffff", thickness: 4 },
    ],
    shadows: [
      { color: "rgba(0, 0, 0, 0.6)", offsetY: 6 },
      { color: "rgba(255, 230, 0, 0.9)", blur: 12 },
    ],
  },
});

const panel = new UIGraphics(layer, { width: 300, height: 200 });
panel.drawRoundedRect(0, 0, 300, 200, 24, {
  fill: "#2060ff",
  stroke: { paint: "#ffffff", width: 4 },
});
```

- Text is laid out in pixels of its style. With `UITextResizeMode.SCALE`, scaling the element with
  constraints does not change the line breaks. With `BREAK` the text rewraps to the width.
- A gradient is laid over the box of what it fills, in fractions of that box from its top left
  corner. For text the box is each line or the whole text (`paintBox`), for a shape its bounds.
- Strokes stack outward from the glyphs in list order. Shadows are cast by the outlined glyphs,
  the first one on top, and a shadow without an offset is a glow.
- `UIGraphics` keeps its shapes until `clear()`. They are drawn in a box as large as the width and
  height the element is created with, y pointing down, and the box is stretched over the element.
- With `lineBox: UITextLineBox.FONT` the height of a line comes from the font metrics, so texts
  of one font aligned by an edge share the baseline.
- A `UIAspectConstraint` without an aspect follows the aspect of the text as it rewraps, and the
  aspect of the texture of a `UIImage`.
- Micro transforms do not redraw the canvas.

### 7. Particle System

Modular pipeline: Spawn -> Behavior -> Rendering.

```typescript
import {
  UIEmitter,
  UISpawnRectangle,
  UISpawnRandomLifetime,
  UISpawnRandomScale,
  UIBehaviorDirectionalGravity,
  UIRenderingTexture,
} from "laymur/particles";

// Unset, a particle lives 1 second at scale 1 (1 px)
const emitter = new UIEmitter(
  layer,
  [
    new UISpawnRectangle([-500, 0], [500, 0]),
    new UISpawnRandomLifetime([2, 3]), // seconds
    new UISpawnRandomScale([24, 48], particleTexture), // px, aspect from the texture
  ],
  [new UIBehaviorDirectionalGravity({ x: 0, y: 100 })],
  [new UIRenderingTexture(particleTexture)],
  { expectedCapacity: 1024 }, // Pre-allocation hint, not a hard limit
);

emitter.play(60); // particles/sec
```

A ring of sparkles drawn without a texture, and a trail that stays on the layer behind a moving
emitter:

```typescript
const ring = new UIEmitter(
  layer,
  [
    new UISpawnCircle(20, [-Math.PI, Math.PI], UICircleDistribution.EVEN),
    new UISpawnRadialVelocity(260), // after the shape: reads the spawn position
    new UISpawnRandomScale(26),
  ],
  [new UIBehaviorVelocityDamping(0.6)],
  [new UIRenderingShape(UIParticleShape.SPARKLE), new UIRenderingColorOverLife(colors)],
  { blendMode: UIBlendMode.ADDITIVE },
);
ring.burst(16);

const trail = new UIEmitter(layer, spawnModules, behaviorModules, renderingModules, {
  space: UIEmitterSpace.WORLD,
});
trail.play(240);
```

Coins that fly into a counter, which counts each one as it lands:

```typescript
const coins = new UIEmitter(
  layer,
  [new UISpawnRandomLifetime([0.9, 1.4]), new UISpawnRandomVelocity([-Math.PI, Math.PI], 300)],
  [new UIBehaviorSeek(counterPosition, 0.25)], // last: arrives at the end of life
  [new UIRenderingTexture(coinTexture)],
  { space: UIEmitterSpace.WORLD },
);
coins.signalParticleDied.on((x, y) => {
  counter.add(1);
  sparks.burstAt(6, x, y);
});
coins.burst(20);
```

Spawn modules write positions relative to the emitter. In `UIEmitterSpace.WORLD` the emitter then
places each particle where it was at the particle's moment within the frame, and particle
positions and the points of behavior modules are layer coordinates. In `LOCAL` space, the default,
live particles move with the emitter.

### 8. Debug Overlay

`UILayerDebug` draws the constraints of a layer as lines with their measured values, and with `showBounds` a frame around every element as it is drawn, micro included. It follows constraints added and removed later, and shows only constraints enabled in the current orientation.

```typescript
import { UIColor } from "laymur";
import { UIExplodedViewDebug, UILayerDebug } from "laymur/debug";

const debug = new UILayerDebug(layer, {
  showHorizontalInterpolation: false,
  showVerticalInterpolation: false,
  showBounds: true,
  colors: { width: new UIColor("yellow") },
});
debug.showAspect = false;
debug.colors.bounds.set("lime");

const exploded = new UIExplodedViewDebug(layer, { yaw: -0.6, pitch: 0.5, spacing: 4 });
exploded.progress = 0.5;
```

- Every kind of constraint is shown by default, and the frames are not. Constraints are drawn in cyan and frames in magenta unless `colors` sets a kind.
- The whole overlay takes two draw calls. A texture layer draws again only on a frame a shown value changed.
- `destroy()` removes the overlay, and destroying the layer does too.

`UIExplodedViewDebug` shows the layer at an angle, with its elements moved apart by their draw order. With `showBounds` the frames stand at the level of their elements, so the two together show which element covers which.

- `progress` runs from 0, the layer as it is, to 1, the full angle and `spacing`, and can be animated.
- The layer takes no input while `progress` is above 0, since the elements are not where the pointers see them. Its mode stays as the application set it.
- `destroy()` shows the layer as it is again.
- A `UIWorldLayer` has no view of its own to turn, and `UIExplodedViewDebug` throws for it.

### 9. Compiling Ahead

Shader programs are built on the first frame an element is drawn in, and that frame can stall. `compile()` builds them ahead, for example behind a loading screen:

```typescript
await layer.compile(renderer);
```

It covers every element of the layer, hidden ones and a hidden layer included, and the scene a `UIScene` draws into its texture. It draws nothing.

- Programs depend on the state of the renderer. Call `compile()` with the render target, color space and tone mapping the layer is drawn with. A texture layer compiles for its own texture.
- A `UIWorldLayer` compiles for the lights and fog of the scene its `object` is in, from three r158 on. Add the object to the scene first. On r157 lit materials of a `UIObjectElement` are built again on their first frame.
- Programs are built for the current state of the elements. A mask added later, another mask function of a `UIProgress` or another transparency mode builds a program on its next frame.
- On three r157 `compile()` builds the programs synchronously and stalls until they are built. From r158 it waits without stalling.
- Without `KHR_parallel_shader_compile` a program still stalls its first frame until the driver finishes it.
- Turn `renderer.debug.checkShaderErrors` off in production. With it on, three reads the logs of every program it builds.
- Three deletes a program together with the last material using it. Once every element of one kind is destroyed, the next such element builds it again.

An element of your own whose scene objects appear on its first frame creates them in a `signalCompiling` handler, for the current state and without advancing in time. A scene it draws apart from the layer goes to `compileScene` of the handler argument.

## API Overview

Most commonly used exports (not exhaustive):

### Core

UIViewportLayer, UITextureLayer, UILayerPlane, UITextureLayerMaterial, UIWorldLayer, UIScenePointerInput, UIObjectElement, UIImage, UIAnimatedImage, UIText, UIGraphics, UINineSlice, UIProgress, UIShapeMask, UITextureMask, UILinearGradient, UIRadialGradient

### Constraints

UIAspectConstraint, UIHorizontalDistanceConstraint, UIVerticalDistanceConstraint, UIHorizontalProportionConstraint, UIVerticalProportionConstraint, UICoverConstraintBuilder, UIFitConstraintBuilder

### Extension Points

UIElement, UIDrawnElement, UIFixedSizeLayer, UIArea, UIGradient, UIResizePolicy, UIViewport, UIProgressMaskFunction, UIMask, UIAffineMatrix3

UIRenderingModule, UISpawnModule, UIBehaviorModule (laymur/particles)

### Particles (laymur/particles)

UIEmitter, UISpawnRectangle, UISpawnCircle, UISpawnRandomLifetime, UISpawnRadialVelocity, UIBehaviorDirectionalGravity, UIBehaviorVelocityDamping, UIBehaviorScaleOverLife, UIBehaviorAlignToVelocity, UIBehaviorOrbit, UIBehaviorBounce, UIBehaviorSeek, UIRenderingTexture, UIRenderingFlipbook, UIRenderingShape, UIRenderingColorOverLife, UIRenderingRandomColor

### Debug (laymur/debug)

UILayerDebug, UIExplodedViewDebug

## License

MIT (c) jango

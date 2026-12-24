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
</p>

## Features

- **Constraint layout** - elements are placed by linear relations to each other and to the screen, with priorities and inequalities, instead of a box model.
- **Portrait, landscape and square in one layout** - each rule can be limited to orientations, and the layout switches as the screen turns.
- **Safe area** - elements can be placed clear of notches, system bars and margins of your own, and the layout scales to the space left.
- **Text effects** - gradient fills, stacked outlines, shadows and glows, redrawn at the screen resolution so text stays sharp at any size.
- **Masks without draw call cost** - soft-edged shape and texture masks that keep masked elements batched.
- **Three.js content inside the UI** - meshes and skeletons laid out as elements, and 3D scenes drawn into an element.
- **UI inside the 3D scene** - a layout drawn onto a mesh or straight into the scene among its objects, with input from the page.
- **Particles in the UI** - an emitter drawn among the elements, in layer units.
- **Constraint debugging** - constraints with their measured values drawn over the layer, and an exploded view of the draw order.

## Installation

```bash
npm install laymur
```

| Peer dependency      | Version            | Needed for              |
| -------------------- | ------------------ | ----------------------- |
| `three`              | >=0.157.0 <0.188.0 | everything              |
| `ferrsign`           | ^0.0.6             | everything              |
| `fast-simplex-noise` | ^4.0.0             | `laymur/particles` only |

Laymur is published as ES modules only and draws with `WebGLRenderer`. It runs on WebGL2, and on
WebGL1 with three releases that still support it (below r163).

### Bundling

Laymur validates arguments (finite numbers, ranges, destroyed objects) unless
`process.env.NODE_ENV` is `"production"`. A bundler replaces that expression with a string, and
the minifier then removes the checks from the production build:

- Vite and webpack set it for you (`"production"` in production builds).
- esbuild: `--define:process.env.NODE_ENV='"production"'`.
- Rollup: `@rollup/plugin-replace` with `"process.env.NODE_ENV": JSON.stringify("production")`.

Without a bundler (an import map, a CDN), `process` does not exist. Define it before importing
laymur:

```html
<script>
  globalThis.process = { env: { NODE_ENV: "development" } }; // or "production"
</script>
```

The published code prefixes the names of class members outside the API with `_private_`. A
minifier does not shorten property names unless told which ones are safe, so give it the prefix:

- terser: `mangle: { properties: { regex: /^_private_/ } }`
- esbuild: `--mangle-props=^_private_`

With the rule the minified core is about 29% smaller, and about 9% smaller after gzip.

## Quick start

A button centered 200 units above the bottom edge of the screen, logging a click. The layer is
1080 units high in landscape and 1920 in portrait, whatever the screen resolution.

```typescript
import {
  UIHorizontalDistanceConstraint,
  UIImage,
  UIMode,
  UIResizePolicyFixedHeight,
  UIVerticalDistanceConstraint,
  UIViewportLayer,
} from "laymur";

const layer = new UIViewportLayer({
  mode: UIMode.INTERACTIVE,
  resizePolicy: new UIResizePolicyFixedHeight(1080, 1920),
});

const button = new UIImage(layer, buttonTexture, { mode: UIMode.INTERACTIVE });
new UIHorizontalDistanceConstraint(layer, button, { anchorA: 0.5, anchorB: 0.5 });
new UIVerticalDistanceConstraint(layer, button, { anchorA: 0, anchorB: 0, distance: 200 });

button.signalPointerClicked.on(() => {
  console.log("Button clicked");
});

// Every frame, after the scene
renderer.render(scene, camera);
layer.render(renderer, deltaTime);
```

- `buttonTexture` is a loaded three.js texture. The button takes its size in pixels.
- Without `UIMode.INTERACTIVE` on both the layer and the button the click does not arrive, see
  [Input](#input).
- The layer follows the window size and draws over the scene by itself.

## Contents

- [Layers](#layers)
- [Constraints](#constraints)
- [Elements](#elements)
- [Text and graphics](#text-and-graphics)
- [Input](#input)
- [Micro-transforms](#micro-transforms)
- [Masks](#masks)
- [Particles](#particles)
- [Debug](#debug)
- [Compiling ahead](#compiling-ahead)
- [Extending](#extending)

## Layers

All UI elements attach to a layer. The kinds of layer differ only in where they draw:

| Layer             | Draws                                                             |
| ----------------- | ----------------------------------------------------------------- |
| `UIViewportLayer` | onto the canvas, over the scene, with the input of the page       |
| `UITextureLayer`  | into a texture, see [Texture layers](#texture-layers)             |
| `UIWorldLayer`    | straight into a scene of yours, see [World layers](#world-layers) |

```typescript
import { UIMode, UIResizePolicyFixedHeight, UIViewportLayer } from "laymur";

const layer = new UIViewportLayer({
  name: "MainHUD",
  mode: UIMode.INTERACTIVE,
  resizePolicy: new UIResizePolicyFixedHeight(1080, 1920),
});
```

- `UIMode.HIDDEN` neither draws a layer nor lets it take input. For input see [Input](#input).
- Layer coordinates start at the bottom left corner, y pointing up.

### Viewport area

A `UIViewportLayer` covers the whole window by default. For a canvas that does not fill the
window (an editor preview, a page with margins), pass the area it covers. The layer then takes its
size and the origin of input positions from that element:

```typescript
import { UIElementViewport, UIViewportLayer } from "laymur";

const viewport = new UIElementViewport(renderer.domElement);
const layer = new UIViewportLayer({ viewport });
// The viewport belongs to the caller and may serve several layers. Destroy it after them.
```

### Resize policies

A resize policy turns the size of the viewport in pixels into the size of a `UIViewportLayer` in
layer units. In a layer with insets it goes by the size of the [safe area](#safe-area).
Constraints work in layer units, so the policy decides how much of the layout fits on a screen.

```typescript
import { UIResizePolicyCross, UIViewportLayer } from "laymur";

// 1920 units wide in landscape, 1920 units high in portrait
const policy = new UIResizePolicyCross(1920, 1920);
const layer = new UIViewportLayer({ resizePolicy: policy });

policy.fixedHeightPortrait = 1600;
```

| Policy                        | Keeps fixed                                                 |
| ----------------------------- | ----------------------------------------------------------- |
| `UIResizePolicyFixedHeight`   | the layer height, a value per orientation                   |
| `UIResizePolicyFixedWidth`    | the layer width, a value per orientation                    |
| `UIResizePolicyCross`         | the longer side: width in landscape, height in portrait     |
| `UIResizePolicyCrossInverted` | the shorter side: height in landscape, width in portrait    |
| `UIResizePolicyCover`         | a rectangle that covers the layer, the layer cut out of it  |
| `UIResizePolicyFit`           | a rectangle that fits inside the layer, the layer around it |
| `UIResizePolicyNone`          | one layer unit per pixel of the viewport, the default       |

- The policies with a value per orientation take an optional value for the square orientation.
  Without it a square layer is scaled by the portrait rule.
- A change of a policy parameter resizes every layer using it on its next frame.

### Safe area

`layer.safeArea` is the part of a `UIViewportLayer` left after its insets. Constraints take it in
place of the layer, so a background stays on the layer and buttons stay clear of the edges:

```typescript
import { UIResizePolicyCrossInverted, UIVerticalDistanceConstraint, UIViewportLayer } from "laymur";

const layer = new UIViewportLayer({
  resizePolicy: new UIResizePolicyCrossInverted(1080, 1080),
  avoidCutouts: true,
  minimumInsets: { left: 0, right: 0, top: 60, bottom: 0 },
});

// The top edge of the button, 40 units below the top of the safe area
new UIVerticalDistanceConstraint(layer.safeArea, button, {
  anchorA: 1,
  anchorB: 1,
  distance: -40,
});
```

A distance from the safe area adds to the cutout. To have the margin of an element cover the cutout
instead, measure the margin from the layer and keep only a small gap to the safe area:

```typescript
import { UIHorizontalDistanceConstraint, UIPriority, UIRelation } from "laymur";

// 120 units from the left edge of the layer
new UIHorizontalDistanceConstraint(layer, button, {
  anchorA: 0,
  anchorB: 0,
  distance: 120,
  priority: UIPriority.P1,
});

// Farther where that is less than 24 units from the cutout
new UIHorizontalDistanceConstraint(layer.safeArea, button, {
  anchorA: 0,
  anchorB: 0,
  distance: 24,
  relation: UIRelation.GREATER_THAN,
});
```

At the right and top edges the distances are negative and the relation is `LESS_THAN`.

- `avoidCutouts` leaves out the cutouts, rounded corners and system bars of the device. It is off
  by default.
- With a `UIElementViewport` only the parts of the cutouts over the element count.
- `minimumInsets` are in CSS pixels, not in layer units. Each side takes the larger of the minimum
  and the cutout. Without either the safe area is the whole layer.
- The resize policy and the orientation follow the size of the safe area, not of the whole layer.
  With `UIResizePolicyCrossInverted(1080, 1080)` the safe area is 1080 units wide in portrait, and
  the layer is wider when there are insets on the sides.
- The insets may change at any time, and on iOS may come only after the first frame. The layer is
  laid out again and fires `signalResized`.

What the browser reports depends on the page:

- On iOS all cutouts are 0 without `viewport-fit=cover` in the viewport meta tag of the page. With
  it the page goes under the cutouts, so everything that must stay clear of them has to be on the
  safe area.
- A cutout may be reported as 0 where there is one: in an older Android WebView, in an application
  that does not pass the insets on to its WebView, or in an iframe. `minimumInsets` apply there
  too.
- Buttons an ad network draws over the page are never reported. Leave room for them with
  `minimumInsets`.

### Orientations

A layer is landscape when wider than high, and portrait otherwise. It is square only when given
the aspects, width divided by height, it counts as square:

```typescript
import { UIResizePolicyFixedHeight, UIViewportLayer } from "laymur";

const layer = new UIViewportLayer({
  squareAspectRange: { min: 0.8, max: 1.25 },
  resizePolicy: new UIResizePolicyFixedHeight(1080, 1920, 1440),
});
```

Inside the range, constraints for only landscape or only portrait are disabled, so the layout
needs rules for the square orientation. See [Orientations of constraints](#orientations-of-constraints).

### Frame order

`render(renderer, deltaTime)` draws a layer, once per frame. It fires `signalUpdating` with the
time since the previous frame, then `signalSynchronizing`, then `signalPreparing` with the
renderer, and then draws. A hidden layer fires none of them.

- State changes on `signalUpdating`, and elements write it into the scene on
  `signalSynchronizing`, so a change made by any handler is drawn on the same frame.
- Update objects of your own drawn with the layer on `signalSynchronizing`.
- Work that needs the renderer, such as drawing into a render target an element shows, goes to
  `signalPreparing`.
- `update(deltaTime)` fires the first two signals without drawing and without a renderer, so a
  layout can be checked without one.

### Color output

A layer drawn into a render target, as by a postprocessing composer, writes linear color there by
default, as three.js materials do, and the composer converts it. For a render target your code
shows without conversion, pass `colorOutput: UIColorOutput.SRGB` to the `UIViewportLayer`. The
layer then writes sRGB color, and three.js objects of your own drawn on it go into a
[`UIObjectElement`](#threejs-objects-as-elements), which makes their materials write sRGB color
too.

### Layer opacity

`opacity`, from 0 to 1, fades a layer of any kind. It scales the alpha of each element on its own,
so where elements overlap the lower ones show through.

```typescript
layer.opacity = 0.5;

// A texture layer faded as a whole: overlapping elements do not show through
plane.material.opacity = 0.5;
```

- Elements with `UITransparencyMode.HASH` are drawn without blending, so they fade dithered.
- The materials of a `UIObjectElement` follow `opacity`, opaque materials excepted. Animating it
  compiles no shaders.
- Objects of your own added through `sceneWrapper` do not follow it. Read `sceneWrapper.opacity`
  to fade them.

### Texture layers

`UITextureLayer` is drawn into a texture rather than onto the canvas, to show the layer in the
scene: on `UILayerPlane`, or on any mesh with uv coordinates through `UITextureLayerMaterial`. Its
size is given in layer units, and the plane width in scene units.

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

The layer takes no input by itself. On a `UILayerPlane`,
[`UIScenePointerInput`](#pointer-input-in-the-scene) passes it the pointer events of the page. To
let the scene decide what reaches the layer and what covers it, raycast the scene and pass the
hits on in layer coordinates, with the pointer methods every layer has:

```typescript
window.addEventListener("pointerdown", (event) => {
  const hit = raycastScene(event); // your raycast, against plane and whatever may cover it
  if (hit?.object === plane && hit.uv) {
    const { x, y } = panel.projectUV(hit.uv);
    panel.pressPointer(x, y, event.pointerId);
  }
});
```

- Moves and releases go to `movePointer(x, y, identifier, pressed)` and
  `releasePointer(x, y, identifier, hovering)`. A drag that leaves the plane keeps its position
  from `plane.intersectRay(ray)`, the intersection with the infinite plane of the layer.
- Call `cancelPointer(identifier)` when a hovering pointer leaves the layer, so that the element
  under it stops being hovered, and `cancelPointers()` when the window loses focus.
- The texture is drawn again only on a frame its content changed: anything changed through
  elements, `sceneWrapper` and the textures of elements, video textures included. Call
  `invalidate()` for content laymur does not see change, such as a render target your code draws
  into, shown by a `UIImage`.
- `pixelsPerUnit` sets the texture resolution and the density text is rasterized at. Seen up close
  or at a slant, raise it or `anisotropy`. Mipmaps are built on WebGL2, and on WebGL1 only for
  power-of-two texture sizes.
- The texture holds what the layer would leave on an sRGB canvas, and on such a canvas a plane
  facing the camera shows it unchanged. In a scene drawn into a linear render target for
  postprocessing, semi-transparent edges come out slightly different from a viewport layer, since
  the layer blends them in sRGB.
- A hidden or destroyed layer hides its material, whatever `visible` of the material is set to.
  `plane.destroy()` frees the plane and `material.dispose()` the program of the material, before
  or after the layer is destroyed.

### World layers

`UIWorldLayer` draws its elements straight into a scene of yours, with no texture. The layer lies
in the XY plane of `object`, centered on its origin and facing +Z. It is `worldWidth` scene units
wide, and the height follows the aspect of the layer.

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

- The elements stand apart along the normal of the plane by their draw order, in a slab at most
  one layer unit thick. A scene object inside the slab cuts through the layer.
- The layer is drawn as one block, after the transparent objects of the scene that are outside a
  `Group` or in a `Group` with a `renderOrder` below 1. It is depth-tested against the scene
  without writing depth. A transparent object in front of the layer that does not write depth
  covers it only inside a `Group` whose `renderOrder` is 2 or more.
- A hidden layer leaves its content out of the scene draw.
- `pixelsPerUnit` sets the density text and canvas-drawn elements are rasterized at.
- Without `UIScenePointerInput`, pass the hits of your own raycast on with the pointer methods, in
  layer coordinates from `intersectRay(ray)`.

### Pointer input in the scene

`UIScenePointerInput` passes the pointer events of the page to a layer shown in the scene: a
`UIWorldLayer`, or a `UITextureLayer` given through its `UILayerPlane`. Each event is cast from
the camera through the element the scene is drawn into, onto the infinite plane of the layer.

```typescript
import { UIScenePointerInput } from "laymur";

const input = new UIScenePointerInput(plane, camera, renderer.domElement);
input.camera = otherCamera;
input.destroy();
```

- Presses outside the element are ignored. A pressed pointer is followed anywhere on the page, so
  a drag that leaves the layer or the element keeps its pointer.
- Objects of the scene in front of the layer do not stop the events. To test them, raycast the
  scene yourself instead and pass the hits on with the pointer methods.
- A hovering pointer that leaves the element or the plane, and a release off the plane, cancel the
  pointer. A window losing focus cancels all of them.
- `destroy()` stops listening and cancels the pointers of the layer. The input stops by itself
  once the layer or the plane is destroyed.

## Constraints

A constraint is a linear relation between the positions and sizes of elements and of the layer.
The solver finds the layout that satisfies the required constraints and as many of the others as
their priorities allow.

```typescript
import {
  UIAspectConstraint,
  UIHorizontalDistanceConstraint,
  UIHorizontalProportionConstraint,
  UIOrientation,
  UIPriority,
  UIRelation,
  UIVerticalDistanceConstraint,
  UIVerticalProportionConstraint,
} from "laymur";

// Keep the aspect of the texture
new UIAspectConstraint(logo);

// Centered horizontally, top edge 80 units below the top of the layer
new UIHorizontalDistanceConstraint(layer, logo, { anchorA: 0.5, anchorB: 0.5 });
new UIVerticalDistanceConstraint(layer, logo, { anchorA: 1, anchorB: 1, distance: -80 });

// 40% of the layer height in landscape
new UIVerticalProportionConstraint(layer, logo, {
  proportion: 0.4,
  orientation: UIOrientation.HORIZONTAL,
  priority: UIPriority.P1,
});

// 30% in portrait and square
new UIVerticalProportionConstraint(layer, logo, {
  proportion: 0.3,
  orientation: UIOrientation.VERTICAL | UIOrientation.SQUARE,
});

// At most 80% of the layer width
new UIHorizontalProportionConstraint(layer, logo, {
  proportion: 0.8,
  relation: UIRelation.LESS_THAN,
});
```

| Constraint                                                                 | Relation                                                           |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `UIWidthConstraint`, `UIHeightConstraint`                                  | size of the element equals a value                                 |
| `UIAspectConstraint`                                                       | width equals height times an aspect                                |
| `UIHorizontalDistanceConstraint`, `UIVerticalDistanceConstraint`           | anchor on B minus anchor on A equals a distance                    |
| `UIHorizontalProportionConstraint`, `UIVerticalProportionConstraint`       | size of B equals size of A times a proportion                      |
| `UIHorizontalInterpolationConstraint`, `UIVerticalInterpolationConstraint` | anchor on C lies between anchors on A and B at factor `t`          |
| `UICustomConstraint`                                                       | any linear relation, see [Custom constraints](#custom-constraints) |

- Element A or B can be the layer or its [safe area](#safe-area).
- Anchors run from 0 to 1 along the axis, left to right and bottom to top, 0.5 being the center.
- Distances and sizes are in layer units. A negative vertical distance goes down.
- `UIAspectConstraint` without an aspect follows the content of the element: the texture of a
  `UIImage`, the text of a `UIText` as it rewraps. For other elements it keeps the current ratio.

### Priorities

`UIPriority.P0`, the default, is required. `P1` to `P7` are preferences from the strongest to the
weakest, each weighing 10 or 100 times as much as the next. Weaker preferences against the same
stronger one add up, so eleven `P7` win over one `P6`.

- The size an element is created with is a `P6` preference, and its position a `P7` preference,
  so a constraint at `P5` or above overrides them.
- Two required constraints that cannot both hold conflict, and the later created one is not
  applied. A conflict throws in development builds and warns in production builds. `applied`
  tells whether the solver applies a constraint.

### Relations

`UIRelation.EQUAL` is the default. With `LESS_THAN` or `GREATER_THAN` the distance from A to B, or
the size of B, is at most or at least the value the constraint gives.

### Orientations of constraints

`orientation` lists the layer orientations a constraint is active in, `UIOrientation.ALWAYS` by
default. Flags combine with `|`. A layer is square only with a `squareAspectRange`, see
[Orientations](#orientations).

### Builders

Builders create a group of constraints in one call and return them.

```typescript
import { UIConstraint2DBuilder, UICoverConstraintBuilder, UIFitConstraintBuilder } from "laymur";

// Both axes at once. A single value applies to both, [h, v] or { h, v } to each.
UIConstraint2DBuilder.distance(layer, badge, { anchorA: 1, anchorB: 1, distance: [-40, -40] });
UIConstraint2DBuilder.size(badge, { size: 120 });

// Background covering the layer, cut on the long side
UICoverConstraintBuilder.build(layer, background);

// Card inside its frame, centered
UIFitConstraintBuilder.build(frame, card);
```

| Builder                               | Creates                                                      |
| ------------------------------------- | ------------------------------------------------------------ |
| `UIConstraint2DBuilder.size`          | width and height                                             |
| `UIConstraint2DBuilder.distance`      | horizontal and vertical distance                             |
| `UIConstraint2DBuilder.proportion`    | horizontal and vertical proportion                           |
| `UIConstraint2DBuilder.interpolation` | horizontal and vertical interpolation                        |
| `UICoverConstraintBuilder.build`      | the second element covers the first, like CSS `cover`        |
| `UIFitConstraintBuilder.build`        | the second element fits inside the first, like CSS `contain` |

The cover and fit builders keep the aspect of the second element unless given
`keepActiveAspect: false`, and align it by `anchorH` and `anchorV`, 0.5 by default.

### Custom constraints

`UICustomConstraint` relates two linear expressions over the solver variables of elements and of
the layer: `xVariable`, `yVariable`, `wVariable` and `hVariable`.

```typescript
import { UICustomConstraint, UIExpression } from "laymur";

// The two buttons together are 600 units wide
new UICustomConstraint(
  layer,
  new UIExpression(0, [
    [buttonA.wVariable, 1],
    [buttonB.wVariable, 1],
  ]),
  new UIExpression(600),
);
```

The constraint copies the expressions. Later changes to them take effect only through `setLHS` and
`setRHS`.

## Elements

| Element           | Draws                                                                                        |
| ----------------- | -------------------------------------------------------------------------------------------- |
| `UIImage`         | a texture or an atlas sprite                                                                 |
| `UIAnimatedImage` | a sequence of textures or sprites as a flipbook                                              |
| `UINineSlice`     | a texture stretched with fixed borders                                                       |
| `UIProgress`      | a texture filled by progress, along a direction or around a center                           |
| `UIText`          | text, see [Text and graphics](#text-and-graphics)                                            |
| `UIGraphics`      | vector shapes, see [Text and graphics](#text-and-graphics)                                   |
| `UIScene`         | a three.js scene rendered into a texture of its own                                          |
| `UIObjectElement` | a three.js object of yours, see [Three.js objects as elements](#threejs-objects-as-elements) |
| `UIDummy`         | nothing, a box for layout, input and masks                                                   |
| `UIAnchor`        | nothing, a point for layout                                                                  |

- Elements are drawn in the order of `zIndex`, 0 by default, and elements with equal values in the
  order of creation, a later one on top.
- An element created on a texture is as large as the texture (the first frame of a
  `UIAnimatedImage`), in pixels divided by the `scale` of an atlas sprite, until constraints size
  it.

### Textures and atlases

Every element that takes a texture takes a three.js `Texture` or an atlas sprite. A sprite has the
fields of a frame of a TexturePacker JSON atlas, trimmed and rotated frames included.

```typescript
import { UIImage } from "laymur";

const icon = new UIImage(layer, {
  texture: atlasTexture,
  frame: { x: 2, y: 2, w: 120, h: 96 },
  rotated: false,
  spriteSourceSize: { x: 4, y: 0, w: 120, h: 96 },
  sourceSize: { w: 128, h: 96 },
});

icon.texture.set(otherSprite);
```

- Trimmed pixels count in the size of the element, so a trimmed sprite takes the place of the
  original image.
- `texture.set()` changes the texture or sprite of an element, and its size with it.
- A texture is measured when it is given. One whose image is not loaded yet counts as 2 by 2
  pixels, so load textures first or size the element with constraints.

### Animated images

```typescript
import { UIAnimatedImage, UIAnimatedImageLoopMode } from "laymur";

const fire = new UIAnimatedImage(layer, fireFrames, {
  frameRate: 30,
  loopMode: UIAnimatedImageLoopMode.PING_PONG,
  playByDefault: true,
});
fire.signalFrameChanged.on((frameIndex) => {
  console.log(frameIndex);
});
```

- `timeScale` sets the playback speed, negative for reverse.
- `frameRate` is 24 and `loopMode` `LOOP` by default.

### Nine-slice

```typescript
import { UINineSlice } from "laymur";

const panel = new UINineSlice(layer, panelTexture, {
  sliceBorders: 0.25,
  sliceRegions: 48,
});
```

- `sliceBorders` is the part of the texture each border takes, from 0 to 1. `sliceRegions` is the
  size of the borders on the element, in layer units, or from 0 to 1 of the element with
  `regionMode: UINineSliceRegionMode.NORMALIZED`.
- Both take one value for all sides or a value per side.
- On an element smaller than its borders all four shrink by one factor until they fit, so the corners
  keep their proportions.
- Both count from the edges of the untrimmed sprite, so trimming in the atlas does not change them.

### Progress bars

```typescript
import { UIProgress, UIProgressMaskFunctionCircular } from "laymur";

const timer = new UIProgress(layer, ringTexture, {
  maskFunction: new UIProgressMaskFunctionCircular(Math.PI / 2),
  progress: 0,
});
timer.progress = 0.75;
```

- `progress` is 1, full, by default.
- `UIProgressMaskFunctionDirectional` fills along a direction, `{ x: 1, y: 0 }` (left to right) by
  default. `UIProgressMaskFunctionCircular` fills around the center from a start angle in radians,
  counter-clockwise from the right edge, or clockwise with `inverseDirection`.

### 3D scenes in an element

`UIScene` renders a three.js scene into a texture of its own and shows it as an element.

```typescript
import { UIScene, UISceneUpdateMode } from "laymur";

const preview = new UIScene(layer, {
  scene: modelScene,
  camera: modelCamera,
  updateMode: UISceneUpdateMode.EVERY_FRAME,
  resolutionFactor: 1,
});
```

- `updateMode` decides when the scene is rendered again. The default,
  `ON_PROPERTIES_CHANGE`, renders when `scene`, `camera` or `updateMode` is set, so an animated
  scene needs `EVERY_FRAME`, `EVERY_SECOND_FRAME`, or `requestUpdate()` in `MANUAL` mode.
- `resolutionFactor` scales the texture against the pixels the element covers on the screen, 0.5
  by default, from 0.1 to 2.
- The camera aspect does not follow the element. Set it when the element changes its aspect.
- `samples` sets multisampling of the texture. WebGL1 ignores it.

### Three.js objects as elements

`UIObjectElement` lays out a three.js object of your own, such as a mesh or a Spine skeleton, as an
element. A rectangle of the object, its content rectangle, is mapped onto the element box, so
constraints work on the box as on any other element.

```typescript
import { UIObjectElement, UIObjectFitMode, UIWidthConstraint } from "laymur";

const badge = new UIObjectElement(layer, mesh, { fitMode: UIObjectFitMode.CONTAIN });
new UIWidthConstraint(badge, { width: 200 });
```

- The content rectangle defaults to the bounds of the object in its XY plane when the element is
  created, and so does the size of the element. `STRETCH` fills the box along each axis, and
  `CONTAIN` keeps the proportions and centers the rectangle.
- The object is scaled in its XY plane only, and its Z stays in layer units, so a flat object is
  expected. A `UIWorldLayer` is at most one layer unit thick, so there the depth of the object is
  flattened to 1/1024. For a model with lighting and depth, draw it in a `UIScene`.
- The object is drawn at the place of the element in the draw order, and follows its mode, micro,
  mask and the [layer opacity](#layer-opacity). Its meshes, lines, points and sprites are drawn
  one after another in the order of the scene graph, and a `renderOrder` set on them is replaced.
- Its materials write sRGB color on a layer writing sRGB color, and are clipped by a
  `UIShapeMask`, materials added later included. Materials that write sRGB color already, as
  those of Spine skeletons do, take `materialsWriteSRGB: true`. A texture mask, a
  `RawShaderMaterial` and a GLSL3 shader throw.
- This changes the shaders of the materials themselves. A material shared with another object
  fades and is masked there too, so give the object materials of its own. A material taken out of
  the object, and every material once the element is destroyed, is drawn as three.js draws it.
- A layer drawn only on change draws again when the element moves or changes its mode. A change
  inside the object, such as an animation, needs `layer.invalidate()`.
- The object is not disposed with the element.

### Color adjustment

Hue, saturation and lightness are values of each element, so elements that differ in them still
batch together.

```typescript
import { UIBlendMode, UITransparencyMode } from "laymur";

element.hue = 180; // hue shift in degrees
element.saturation = 0.5; // multiplier (1 = unchanged, 0 = grayscale)
element.lightness = 0.1; // offset (0 = unchanged)

// Additive blending (light accumulation)
element.blendMode = UIBlendMode.ADDITIVE;

// Dithered transparency without blending
element.transparencyMode = UITransparencyMode.HASH;
```

- Hue, saturation and lightness apply to the linear color, so a hue shift does not match the one a
  color picker shows for the sRGB value.
- `blendMode` affects only `UITransparencyMode.BLEND`, the default.
- A built-in element with `color.a` at 0 takes no draw call. Its `mode` stays as it is, so it still
  takes input. A subclass of `UIElement` gets the same by calling `applyColorAlpha` when its color
  changes.

## Text and graphics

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

- Text is a string, a span `{ text, style }` or an array of them. A span style overrides
  `commonStyle` for its part of the text.
- Text is laid out in pixels of its style, and wraps at `maxLineWidth`, 1024 by default. With
  `UITextResizeMode.SCALE`, the default, scaling the element with constraints does not change the
  line breaks. With `BREAK` the text rewraps to the width.
- A change of the text changes the size of the element, and the layout is solved again. With
  `reserve` the size stays, see [Text of a fixed size](#text-of-a-fixed-size).
- Right-to-left and mixed-direction text is reordered by the direction of its first strong
  character, or by `direction`.
- A gradient is laid over the box of what it fills, in fractions of that box from its top left
  corner. For text the box is each line or the whole text (`paintBox`), for a shape its bounds.
- Strokes stack outward from the glyphs in list order. Shadows are cast by the outlined glyphs,
  the first one on top, and a shadow without an offset is a glow. A miter join pads the text by
  its `miterLimit` times the outline width, so a large limit makes a larger canvas.
- Browsers without letter spacing on a 2D canvas get `letterSpacing` by placing letters one by
  one. There, words in scripts whose letters join or combine, such as Arabic and Devanagari, are
  drawn without it.
- With `fontVariantNumeric: "tabular-nums"` every digit takes the room of the largest one, so
  numbers with as many digits are as large and their digits stand in columns.
- With `lineBox: UITextLineBox.FONT` the height of a line comes from the font metrics, so texts of
  one font aligned by an edge share the baseline.
- `UIGraphics` keeps its shapes until `clear()`. They are drawn in a box as large as the width and
  height the element is created with, y pointing down, and the box is stretched over the element.
- Set `frequentRedraw: true` for content that changes every frame or nearly so, such as a running
  timer. The CPU then draws the canvas, and uploading it does not hold up the frame. On an Android
  phone two such small texts took about 12 ms of every frame without it. Leave it off for content
  drawn once or rarely, since the GPU draws large texts faster. It is set only in the constructor,
  and browsers without `willReadFrequently`, Safari before 18.0 among them, ignore it.
- Text enlarged by a micro-transform is not redrawn and blurs. Enlarge it with constraints to
  keep it sharp.

### Shared textures

Each `UIText` and `UIGraphics` has a texture of its own by default, so each takes a draw call.
Elements given one `UICanvasAtlas` share a texture and batch together:

```typescript
import { UICanvasAtlas, UIGraphics, UIText } from "laymur";

const atlas = new UICanvasAtlas();

new UIText(layer, "AMMO", { zIndex: 1, atlas });
new UIText(layer, "HEALTH", { zIndex: 1, atlas });
new UIGraphics(layer, { width: 40, height: 40, zIndex: 1, atlas });
```

- Only neighbors in the draw order batch. An image or another element drawn between two texts
  splits them, so give the elements of one atlas a `zIndex` of their own where the look allows it.
- Elements with `frequentRedraw` share a texture apart from the rest, and do not batch with them.
- One atlas serves any number of layers drawn with one renderer. Layers never batch with each
  other, but they share the memory.
- Content larger than about a megapixel on the screen gets a texture of its own.
- The textures are freed with the elements, so an atlas is not destroyed by hand.
- The atlas is set only in the constructor. On WebGL1 it has no effect, and a `WebGL1Renderer` in a
  browser with WebGL2 throws.

### Text of a fixed size

For counters, timers and buttons whose label changes, give the text a sample of the longest
content it is going to show. The element takes the size of the sample and keeps it, and changing
the content moves nothing laid out against it.

```typescript
const ammo = new UIText(layer, "30", {
  reserve: "000",
  commonStyle: { fontSize: 48, align: "right", fontVariantNumeric: "tabular-nums" },
});

const action = new UIText(layer, "BUY", {
  reserve: ["BUY", "EQUIP", "NOT ENOUGH COINS"],
  commonStyle: { fontSize: 32, align: "center" },
});

ammo.content = "7";
```

- A number that changes every frame also needs `frequentRedraw: true`, see
  [Text and graphics](#text-and-graphics).
- Several samples reserve the largest width and the largest height among them. They are laid out
  in `commonStyle`.
- The content is aligned in the reserve by `align` and centered vertically. Content that does not
  fit is scaled down. Without `tabular-nums` some digits of a font may be wider than the zeros of
  a sample.
- Neighbors are laid out against the reserve, not the glyphs. Align the content to the side of the
  neighbor that has to stay close to it.
- Lines are as high as the font, `UITextLineBox.FONT`, unless `lineBox` is set.
- `reserve = []` sizes the element by its content again.

## Input

An element takes pointer input in `UIMode.INTERACTIVE` or `UIMode.INTERACTIVE_TRANSPARENT`, on a
layer in `UIMode.INTERACTIVE`. The default mode of both is `UIMode.VISIBLE`, drawn without input.

```typescript
import { UIAreaCircle, UIImage, UIMode } from "laymur";

const button = new UIImage(layer, buttonTexture, {
  mode: UIMode.INTERACTIVE,
  interactionArea: new UIAreaCircle(0.5, 0.5, 0.5),
});

button.signalPointerPressed.on(() => {
  button.micro.scaleX = button.micro.scaleY = 0.9;
});
button.signalPointerCancelled.on(() => {
  button.micro.scaleX = button.micro.scaleY = 1;
});
button.signalPointerClicked.on(({ x, y }) => {
  button.micro.scaleX = button.micro.scaleY = 1;
  console.log("Clicked at", x, y);
});
```

| Signal                   | Fires when a pointer                                  |
| ------------------------ | ----------------------------------------------------- |
| `signalPointerPressed`   | is pressed over the element                           |
| `signalPointerReleased`  | is released over the element                          |
| `signalPointerClicked`   | pressed on the element is released over it            |
| `signalPointerCancelled` | pressed on the element ends without a click           |
| `signalPointerDragged`   | pressed on the element moves, over the element or not |
| `signalPointerMoved`     | moves over the element                                |
| `signalPointerEntered`   | enters the element                                    |
| `signalPointerLeft`      | leaves the element                                    |

- `INTERACTIVE` stops a press from reaching the elements below, and `INTERACTIVE_TRANSPARENT`
  passes it on.
- An element that catches a press holds the pointer until it is released, and then exactly one of
  `signalPointerClicked` and `signalPointerCancelled` follows. A cancel comes after a release
  outside the element, a cancel by the browser (a system gesture, scrolling, a popup), or the
  element stopping to take input. Reset there what was started on press.
- Positions are in layer coordinates.
- A released touch or pen leaves the element, and a released mouse stays over it.
- `interactionArea` is the hit shape in coordinates of the element, from (0, 0) at the bottom left
  to (1, 1) at the top right: `UIAreaRectangle`, the default, `UIAreaRoundedRectangle`,
  `UIAreaCircle` or `UIAreaPolygon`.
- Input follows [micro-transforms](#micro-transforms), and a [shape mask](#masks) clips it.
- Every layer fires `signalPointerPressed`, `signalPointerMoved`, `signalPointerReleased` and
  `signalPointerCancelled` for each pointer event it takes, in layer coordinates and before its
  elements see it. A cancel carries the last position the layer saw.

### Pointers of your own

A `UIViewportLayer` takes the pointer events of the page while `pageInput` is on, the default.
With it off, the layer takes only the events passed through the
[pointer methods](#texture-layers), such as those of a cursor the application draws while the
mouse is captured:

```typescript
const CURSOR = -1;
menu.pageInput = false;
// Each frame and on every click of the captured mouse, in layer coordinates
menu.movePointer(cursor.x, cursor.y, CURSOR, buttonHeld);
menu.pressPointer(cursor.x, cursor.y, CURSOR);
menu.releasePointer(cursor.x, cursor.y, CURSOR, true);
```

- Turning `pageInput` off cancels every pointer the layer holds, so pass your own after it.
- With `pageInput` off, call `cancelPointers()` yourself when the window loses focus.
- Pass identifiers no pointer of the page has, such as negative ones.

## Micro-transforms

`micro` offsets, scales and rotates an element on top of its layout, without running the solver.

```typescript
element.micro.scaleX = Math.sin(Date.now() * 0.001) + 1;
element.micro.rotation += 0.01;
```

- `x` and `y` offset in layer units, `scaleX` and `scaleY` multiply, `rotation` is in radians.
- Scale and rotation go around `anchorX` and `anchorY`, from 0 to 1 of the element, its center by
  default.
- Input follows micro-transforms, so a moved, rotated or scaled element is hit where it is drawn.
  Turn it off where the hit area should stay put, such as a button shrinking while pressed:

```typescript
button.micro.affectsInput = false;
```

## Masks

A mask follows the rectangle of a source element or of the layer, so it is laid out with
constraints. Masked elements still batch together, and the renderer needs no stencil buffer. One mask serves any number of elements of the layer of its source,
through their `mask` property, and lives as long as its source. `UIShapeMask` cuts an analytic
shape, `UITextureMask` takes the shape from a texture.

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

A shape mask also clips input, unless created with `clipInput: false`. Particles are not clipped.
A shape mask on a [`UIObjectElement`](#threejs-objects-as-elements) clips the materials of its
object.

`UITextureMask` stretches a texture or an atlas frame over the source rectangle the way a `UIImage`
of the source size would draw it, and follows the micro-transform of the source, rotation and
mirroring included. It reads one channel, alpha by default. `threshold` and `softness` remap the
mask values. By default the values are taken as they are, and with `softness: 0` the mask cuts at
the threshold.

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

- Elements masked by frames of one texture batch together, and a frame change only updates their
  instance data. A mask texture of its own puts an element into a batch of its own.
- Nothing outside the frame is read, so atlas neighbours do not leak in. Bilinear filtering still
  reaches half a texel past the frame edge, so mask frames need the usual atlas padding or
  extrusion.
- The red, green and blue channels of an sRGB texture are decoded only where the hardware supports
  sRGB. A mask in those channels belongs in a texture without a color space. Alpha is never
  decoded.
- Texture masks do not clip input, and a `UIObjectElement` does not take them.

## Particles

`UIEmitter` from `laymur/particles` builds each particle from three lists of modules: spawn
modules set it up when it is born, behavior modules change it every frame, and rendering modules
draw it.

```typescript
import {
  UIBehaviorDirectionalGravity,
  UIEmitter,
  UIRenderingTexture,
  UISpawnRandomLifetime,
  UISpawnRandomScale,
  UISpawnRectangle,
} from "laymur/particles";

// Unset, a particle lives 1 second at scale 1 (1 layer unit)
const emitter = new UIEmitter(
  layer,
  [
    new UISpawnRectangle([-500, 0], [500, 0]),
    new UISpawnRandomLifetime([2, 3]), // seconds
    new UISpawnRandomScale([24, 48], particleTexture), // layer units, aspect from the texture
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
import { UIBlendMode } from "laymur";
import {
  UIBehaviorVelocityDamping,
  UICircleDistribution,
  UIEmitter,
  UIEmitterSpace,
  UIParticleShape,
  UIRenderingColorOverLife,
  UIRenderingShape,
  UISpawnCircle,
  UISpawnRadialVelocity,
  UISpawnRandomScale,
} from "laymur/particles";

const ring = new UIEmitter(
  layer,
  [
    new UISpawnCircle(20, [-Math.PI, Math.PI], UICircleDistribution.EVEN),
    new UISpawnRadialVelocity(260), // after the shape, since it reads the spawn position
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
import {
  UIBehaviorSeek,
  UIEmitter,
  UIEmitterSpace,
  UIRenderingTexture,
  UISpawnRandomLifetime,
  UISpawnRandomVelocity,
} from "laymur/particles";

const coins = new UIEmitter(
  layer,
  [new UISpawnRandomLifetime([0.9, 1.4]), new UISpawnRandomVelocity([-Math.PI, Math.PI], 300)],
  [new UIBehaviorSeek(counterPosition, 0.25)], // last, so it arrives at the end of life
  [new UIRenderingTexture(coinTexture)],
  { space: UIEmitterSpace.WORLD },
);
coins.signalParticleDied.on((x, y) => {
  counter.add(1);
  sparks.burstAt(6, x, y);
});
coins.burst(20);
```

- Spawn modules write positions relative to the emitter. In `UIEmitterSpace.WORLD` the emitter
  then places each particle where it was at the particle's moment within the frame, and particle
  positions and the points of behavior modules are layer coordinates. In `LOCAL` space, the
  default, live particles move with the emitter.
- Modules run in list order, so a module that reads a value goes after the one that writes it.
- `play(rate, options)` emits continuously, for `duration` seconds if given, and adds
  `ratePerDistance`, `burstCount` and `burstInterval`. `burst(count)` and `burstAt(count, x, y)`
  emit at once, `prewarm(duration)` advances the emitter ahead, `stop()` ends emission and
  `clear()` removes live particles.
- Emitters with one `seed` and one sequence of spawns produce the same particles.
- Frames longer than `maxDeltaTime`, 0.1 seconds by default, are clamped, as after a hidden tab.

## Debug

`UILayerDebug` from `laymur/debug` draws the constraints of a layer as lines with their measured
values, and with `showBounds` a frame around every element as it is drawn, micro included. It
follows constraints added and removed later, and shows only constraints enabled in the current
orientation.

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

- Every kind of constraint is shown by default, and the frames are not. Constraints are drawn in
  cyan and frames in magenta unless `colors` sets a kind.
- The whole overlay takes two draw calls. A texture layer draws again only on a frame a shown
  value changed.
- `destroy()` removes the overlay, and destroying the layer does too.

`UIExplodedViewDebug` shows the layer at an angle, with its elements moved apart by their draw
order. With `showBounds` the frames stand at the level of their elements, so the two together show
which element covers which.

- `progress` runs from 0, the layer as it is, to 1, the full angle and `spacing`, and can be
  animated.
- The layer takes no input while `progress` is above 0, since the elements are not where the
  pointers see them. Its mode stays as the application set it.
- `destroy()` shows the layer as it is again.
- A `UIWorldLayer` has no view of its own to turn, and `UIExplodedViewDebug` throws for it.

## Compiling ahead

Shader programs are built on the first frame an element is drawn in, and that frame can stall.
`compile()` builds them ahead, for example behind a loading screen:

```typescript
await layer.compile(renderer);
```

It covers every element of the layer, hidden ones and a hidden layer included, and the scene a
`UIScene` draws into its texture. It draws nothing.

- Programs depend on the state of the renderer. Call `compile()` with the render target, color
  space and tone mapping the layer is drawn with. A texture layer compiles for its own texture.
- A `UIWorldLayer` compiles for the lights and fog of the scene its `object` is in, from three r158
  on. Add the object to the scene first. On r157 lit materials of a `UIObjectElement` are built
  again on their first frame.
- Programs are built for the current state of the elements. A mask added later, another mask
  function of a `UIProgress` or another transparency mode builds a program on its next frame.
- On three r157 `compile()` builds the programs synchronously and stalls until they are built.
  From r158 it resolves once the programs can be drawn without waiting for the driver.
- Without `KHR_parallel_shader_compile` the driver cannot tell whether a build has ended. From
  r158 `compile()` then waits for each program in a timer callback of its own, a stall per
  program, and the first frame that draws the layer does not wait for them. On r157 each program
  stalls on its first draw instead.
- Turn `renderer.debug.checkShaderErrors` off in production. With it on, three reads the logs of
  every program it builds.
- Three deletes a program together with the last material using it. Once every element of one
  kind is destroyed, the next such element builds it again.

## Extending

| Base class               | Subclass for                                    | Implement                                                                         |
| ------------------------ | ----------------------------------------------- | --------------------------------------------------------------------------------- |
| `UIElement`              | an element drawn as a quad                      | a GLSL source defining `vec4 draw()`, reading `p_uv` and properties as `p_<name>` |
| `UIDrawnElement`         | an element with objects of its own in the scene | `onUpdate`, `onSynchronize`, `onCompile`                                          |
| `UIResizePolicy`         | a scaling rule                                  | `calculateScale(width, height, orientation)`, returning layer units per pixel     |
| `UIArea`                 | a hit shape                                     | `contains(x, y)` in coordinates of the element, 0 to 1                            |
| `UIProgressMaskFunction` | a progress fill                                 | a GLSL source defining `float calculateMask()`                                    |
| `UISpawnModule`          | a spawn module                                  | `requiredProperties` and `spawn`                                                  |
| `UIBehaviorModule`       | a behavior module                               | `requiredProperties` and `update`                                                 |
| `UIRenderingModule`      | a rendering module                              | `requiredUniforms` and a GLSL `source` defining `vec4 draw()`                     |

- Elements of one `UIElement` subclass that share the source and textures batch together.
  Textures are uniforms and other properties are per instance, updated through
  `sceneWrapper.setProperties`.
- A subclass calls `markChanged()` when a parameter of its policy or mask function changes, so the
  layers using it update on their next frame.
- The colors of all rendering modules of an emitter are multiplied.
- An element whose scene objects appear on its first frame creates them in a `signalCompiling`
  handler, for the current state and without advancing in time. A scene it draws apart from the
  layer goes to `compileScene` of the handler argument.

## Development

```bash
npm install
npm run build
npm test
npm run lint
```

## License

[MIT](./LICENSE)

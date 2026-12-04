import { Texture } from "three";
import { describe, expect, it } from "vitest";

import type { UIAnimatedImageOptions } from "../../src/core/index.js";
import { UIAnimatedImage, UIAnimatedImageLoopMode } from "../../src/core/index.js";
import { createLayer } from "../helpers/elements.js";

const FRAME_RATE = 4;
const FRAME = 1 / FRAME_RATE;

function createAnimation(options: Partial<UIAnimatedImageOptions> = {}) {
  const layer = createLayer();
  const frames = [0, 1, 2, 3].map(() => new Texture());
  const animation = new UIAnimatedImage(layer, frames, {
    width: 10,
    height: 10,
    frameRate: FRAME_RATE,
    playByDefault: true,
    ...options,
  });
  const play = (frameCount: number): number[] => {
    const shown: number[] = [];
    for (let index = 0; index < frameCount; index++) {
      layer.update(FRAME);
      shown.push(animation.frameIndex);
    }
    return shown;
  };
  return { layer, animation, play };
}

describe("UIAnimatedImage", () => {
  it("shows one frame per frame duration and loops", () => {
    const { layer, animation, play } = createAnimation();
    expect(animation.frameIndex).toBe(0);
    expect(play(6)).toEqual([1, 2, 3, 0, 1, 2]);
    expect(animation.duration).toBe(1);
    layer.destroy();
  });

  it("plays backwards with a negative time scale", () => {
    const { layer, play } = createAnimation({ timeScale: -1 });
    expect(play(5)).toEqual([3, 2, 1, 0, 3]);
    layer.destroy();
  });

  it("goes back and forth without repeating the end frames in PING_PONG", () => {
    const { layer, play } = createAnimation({ loopMode: UIAnimatedImageLoopMode.PING_PONG });
    expect(play(8)).toEqual([1, 2, 3, 2, 1, 0, 1, 2]);
    layer.destroy();
  });

  it("stops on the last frame and reports a pause without looping", () => {
    const { layer, animation, play } = createAnimation({ loopMode: UIAnimatedImageLoopMode.NONE });
    const pauses: number[] = [];
    animation.signalPaused.on(() => pauses.push(1));
    expect(play(6)).toEqual([1, 2, 3, 3, 3, 3]);
    expect(pauses).toEqual([1]);
    layer.destroy();
  });

  it("accumulates time over updates shorter than a frame", () => {
    const { layer, animation } = createAnimation();
    for (let index = 0; index < 5; index++) {
      layer.update(FRAME / 5);
    }
    expect(animation.frameIndex).toBe(1);
    layer.destroy();
  });

  it("stands still until played, and pause keeps the frame", () => {
    const { layer, animation, play } = createAnimation({ playByDefault: false });
    expect(play(2)).toEqual([0, 0]);
    animation.play();
    expect(play(2)).toEqual([1, 2]);
    animation.pause();
    expect(play(2)).toEqual([2, 2]);
    layer.destroy();
  });

  it("returns to the first frame on stop", () => {
    const { layer, animation, play } = createAnimation();
    const events: string[] = [];
    animation.signalStopped.on(() => events.push("stop"));
    play(2);
    animation.stop();
    expect(animation.frameIndex).toBe(0);
    expect(play(2)).toEqual([0, 0]);
    animation.stop();
    expect(events).toEqual(["stop"]);
    layer.destroy();
  });

  it("reports each frame change once", () => {
    const { layer, animation } = createAnimation();
    const frames: number[] = [];
    animation.signalFrameChanged.on((frame) => frames.push(frame));
    layer.update(FRAME);
    layer.update(FRAME / 2);
    layer.update(FRAME * 2);
    expect(frames).toEqual([1, 3]);
    layer.destroy();
  });

  it("goes on from a frame set by hand", () => {
    const { layer, animation, play } = createAnimation();
    animation.frameIndex = 2;
    expect(play(1)).toEqual([3]);
    expect(() => (animation.frameIndex = 4)).toThrow();
    expect(() => (animation.frameIndex = 1.5)).toThrow();
    layer.destroy();
  });

  it("refuses an empty sequence and invalid rates", () => {
    const layer = createLayer();
    expect(() => new UIAnimatedImage(layer, [])).toThrow();
    expect(() => createAnimation({ frameRate: 0 })).toThrow();
    expect(() => createAnimation({ timeScale: Number.NaN })).toThrow();
    const { animation } = createAnimation();
    expect(() => (animation.frameRate = -1)).toThrow();
    layer.destroy();
  });
});

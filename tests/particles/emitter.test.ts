import { describe, expect, it, vi } from "vitest";

import type { UILayer } from "../../src/core/index.js";
import { UITextureLayer } from "../../src/core/index.js";
import type { UIBehaviorModule, UIEmitterOptions } from "../../src/particles/index.js";
import {
  UIBehaviorSeek,
  UIEmitter,
  UIEmitterSpace,
  UISpawnModule,
  UISpawnOffset,
  UISpawnRandomLifetime,
  UISpawnRandomVelocity,
} from "../../src/particles/index.js";

const STEP = 0.0625;

interface Death {
  x: number;
  y: number;
  time: number;
}

interface Scene {
  layer: UILayer;
  emitter: UIEmitter;
  deaths: Death[];
  run: (seconds: number, step?: number) => void;
}

function createScene(
  spawnSequence: UISpawnModule[] = [],
  behaviorSequence: UIBehaviorModule[] = [],
  options: Partial<UIEmitterOptions> = {},
): Scene {
  const layer = new UITextureLayer({ width: 400, height: 400 });
  const emitter = new UIEmitter(layer, spawnSequence, behaviorSequence, [], {
    seed: 7,
    ...options,
  });
  const deaths: Death[] = [];
  let time = 0;
  emitter.signalParticleDied.on((x, y) => deaths.push({ x, y, time }));
  const run = (seconds: number, step = STEP): void => {
    const frames = Math.round(seconds / step);
    for (let frame = 0; frame < frames; frame++) {
      time += step;
      layer.update(step);
    }
  };
  return { layer, emitter, deaths, run };
}

class DestroyTrackingSpawn extends UISpawnModule<{ builtin: "Matrix4" }> {
  public readonly requiredProperties = { builtin: "Matrix4" } as const;
  public override readonly destroy = vi.fn();

  public spawn(): void {
    return;
  }
}

describe("UIEmitter", () => {
  it("keeps burst particles for their lifetime and reports each death", () => {
    const { emitter, deaths, run, layer } = createScene();
    emitter.burst(5);
    run(15 * STEP);
    expect(deaths).toHaveLength(0);
    run(STEP);
    expect(deaths).toHaveLength(5);
    layer.destroy();
  });

  it("emits the rate times the duration of a timed emission", () => {
    const { emitter, deaths, run, layer } = createScene([new UISpawnRandomLifetime(0.25)]);
    emitter.play(16, { duration: 1 });
    run(3);
    expect(deaths).toHaveLength(16);
    layer.destroy();
  });

  it("emits nothing more after stop while the live particles play out", () => {
    const { emitter, deaths, run, layer } = createScene();
    emitter.play(16);
    run(0.5);
    emitter.stop();
    run(3);
    expect(deaths).toHaveLength(8);
    layer.destroy();
  });

  it("clamps a long frame to the longest frame step", () => {
    const clamped = createScene();
    clamped.emitter.play(10);
    clamped.layer.update(5);
    clamped.emitter.stop();
    clamped.run(2);
    expect(clamped.deaths).toHaveLength(1);
    clamped.layer.destroy();

    const longer = createScene([], [], { maxDeltaTime: 0.5 });
    expect(longer.emitter.maxDeltaTime).toBe(0.5);
    longer.emitter.play(10);
    longer.layer.update(5);
    longer.emitter.stop();
    longer.run(2);
    expect(longer.deaths).toHaveLength(5);
    longer.layer.destroy();
  });

  it("holds more particles than the expected capacity", () => {
    const { emitter, deaths, run, layer } = createScene([], [], {
      expectedCapacity: 4,
      capacityStep: 4,
    });
    emitter.burst(100);
    emitter.burst(37);
    run(2);
    expect(deaths).toHaveLength(137);
    layer.destroy();
  });

  it("reports deaths at the particle position in layer coordinates", () => {
    const { emitter, deaths, run, layer } = createScene([new UISpawnOffset([3, 4])], [], {
      x: 50,
      y: 60,
    });
    emitter.burst(2);
    run(2);
    expect(deaths.map(({ x, y }) => [x, y])).toEqual([
      [53, 64],
      [53, 64],
    ]);
    layer.destroy();
  });

  it("moves live particles with the emitter in local space only", () => {
    const local = createScene([], [], { space: UIEmitterSpace.LOCAL });
    local.emitter.burst(1);
    local.run(0.5);
    local.emitter.x = 100;
    local.run(1);
    expect(local.deaths.map(({ x }) => x)).toEqual([100]);
    local.layer.destroy();

    const world = createScene([], [], { space: UIEmitterSpace.WORLD });
    world.emitter.burst(1);
    world.run(0.5);
    world.emitter.x = 100;
    world.run(1);
    expect(world.deaths.map(({ x }) => x)).toEqual([0]);
    world.layer.destroy();
  });

  it("keeps the layer position of live particles when the space changes", () => {
    const { emitter, deaths, run, layer } = createScene([], [], { x: 30, y: 40 });
    emitter.burst(1);
    run(0.5);
    emitter.space = UIEmitterSpace.WORLD;
    emitter.x = 200;
    run(1);
    expect(deaths.map(({ x, y }) => [x, y])).toEqual([[30, 40]]);
    layer.destroy();
  });

  it("spawns a burst at a given point", () => {
    const { emitter, deaths, run, layer } = createScene([], [], { space: UIEmitterSpace.WORLD });
    emitter.burstAt(3, 120, -15);
    run(2);
    expect(deaths.map(({ x, y }) => [x, y])).toEqual([
      [120, -15],
      [120, -15],
      [120, -15],
    ]);
    layer.destroy();
  });

  it("moves particles along their velocity", () => {
    const { emitter, deaths, run, layer } = createScene([
      new UISpawnRandomVelocity(0, 40),
      new UISpawnRandomLifetime(0.5),
    ]);
    emitter.burst(1);
    run(1);
    expect(deaths).toHaveLength(1);
    expect(deaths[0].x).toBeGreaterThan(0);
    expect(deaths[0].x).toBeLessThanOrEqual(20 + 1e-4);
    expect(deaths[0].y).toBeCloseTo(0, 4);
    layer.destroy();
  });

  it("brings seeking particles to the target at their death", () => {
    const { emitter, deaths, run, layer } = createScene(
      [new UISpawnRandomVelocity([-Math.PI, Math.PI], [50, 150]), new UISpawnRandomLifetime(0.75)],
      [new UIBehaviorSeek([80, -30])],
      { x: 10, y: 20, space: UIEmitterSpace.WORLD },
    );
    emitter.burst(10);
    run(2);
    expect(deaths).toHaveLength(10);
    for (const { x, y } of deaths) {
      expect(x).toBeCloseTo(80, 2);
      expect(y).toBeCloseTo(-30, 2);
    }
    layer.destroy();
  });

  it("spreads the particles of a frame along the path the emitter moved in world space", () => {
    const { emitter, deaths, run, layer } = createScene([], [], { space: UIEmitterSpace.WORLD });
    emitter.play(0, { ratePerDistance: 0.1 });
    run(STEP);
    emitter.x = 100;
    run(STEP);
    emitter.stop();
    run(2);
    expect(deaths.map(({ x }) => x).sort((first, second) => first - second)).toEqual([
      10, 20, 30, 40, 50, 60, 70, 80, 90, 100,
    ]);
    layer.destroy();
  });

  it("removes all live particles on clear", () => {
    const { emitter, deaths, run, layer } = createScene();
    emitter.burst(5);
    run(0.5);
    emitter.clear();
    run(2);
    expect(deaths).toHaveLength(0);
    layer.destroy();
  });

  it("lets a death callback spawn particles on the same emitter", () => {
    const { emitter, deaths, run, layer } = createScene([new UISpawnRandomLifetime(0.25)]);
    emitter.signalParticleDied.on((x, y) => {
      if (deaths.length === 1) {
        emitter.burstAt(1, x, y);
      }
    });
    emitter.burst(1);
    run(2);
    expect(deaths).toHaveLength(2);
    expect(deaths[1].time - deaths[0].time).toBeCloseTo(0.25, 6);
    layer.destroy();
  });

  it("shows a prewarmed emission in full from the first frame", () => {
    const { emitter, deaths, run, layer } = createScene();
    emitter.play(10);
    emitter.prewarm(2);
    const diedInPrewarm = deaths.length;
    emitter.stop();
    run(2);
    expect(diedInPrewarm).toBeGreaterThanOrEqual(9);
    expect(diedInPrewarm).toBeLessThanOrEqual(11);
    expect(deaths.length - diedInPrewarm).toBeGreaterThanOrEqual(9);
    expect(deaths.length - diedInPrewarm).toBeLessThanOrEqual(11);
    layer.destroy();
  });

  it("repeats the particles of a seed, also after the seed is set again", () => {
    const lifetimesOf = (seed: number, reset: boolean): number[] => {
      const { emitter, deaths, run, layer } = createScene(
        [new UISpawnRandomLifetime([0.1, 1.9])],
        [],
        { seed },
      );
      if (reset) {
        emitter.burst(20);
        run(2);
        deaths.length = 0;
        emitter.seed = seed;
      }
      emitter.burst(20);
      run(2);
      const times = deaths.map(({ time }) => time);
      layer.destroy();
      return times.map((time) => time - (reset ? 2 : 0));
    };
    const first = lifetimesOf(11, false);
    expect(new Set(first).size).toBeGreaterThan(5);
    expect(lifetimesOf(11, false)).toEqual(first);
    expect(lifetimesOf(11, true)).toEqual(first);
    expect(lifetimesOf(12, false)).not.toEqual(first);
  });

  it("destroys its modules on destroy unless told not to", () => {
    const owned = new DestroyTrackingSpawn();
    const layer = new UITextureLayer({ width: 100, height: 100 });
    new UIEmitter(layer, [owned], [], []).destroy();
    expect(owned.destroy).toHaveBeenCalledTimes(1);

    const shared = new DestroyTrackingSpawn();
    new UIEmitter(layer, [shared], [], [], { automaticallyDestroyModules: false }).destroy();
    expect(shared.destroy).not.toHaveBeenCalled();
    layer.destroy();
  });

  it("stops simulating and rejects calls once destroyed", () => {
    const { emitter, deaths, run, layer } = createScene();
    emitter.burst(3);
    emitter.destroy();
    run(2);
    expect(deaths).toHaveLength(0);
    expect(() => emitter.burst(1)).toThrow();
    expect(() => emitter.play(1)).toThrow();
    layer.destroy();
  });

  it("rejects invalid counts, seeds and steps", () => {
    const { emitter, layer } = createScene();
    expect(() => emitter.burst(-1)).toThrow();
    expect(() => emitter.burst(1.5)).toThrow();
    expect(() => emitter.burstAt(1, Number.NaN, 0)).toThrow();
    expect(() => (emitter.seed = -1)).toThrow();
    expect(() => (emitter.seed = 0.5)).toThrow();
    expect(() => (emitter.maxDeltaTime = 0)).toThrow();
    expect(() => emitter.prewarm(-1)).toThrow();
    expect(() => emitter.prewarm(1, 0)).toThrow();
    expect(() => emitter.play(-5)).toThrow();
    expect(() => new UIEmitter(layer, [], [], [], { seed: 1.5 })).toThrow();
    expect(() => new UIEmitter(layer, [], [], [], { maxDeltaTime: -1 })).toThrow();
    layer.destroy();
  });
});

import { describe, expect, it } from "vitest";

import {
  BUILTIN_OFFSET_LIFETIME,
  BUILTIN_OFFSET_POSITION_X,
  BUILTIN_OFFSET_POSITION_Y,
  BUILTIN_OFFSET_ROTATION,
  BUILTIN_OFFSET_SCALE_X,
  BUILTIN_OFFSET_SCALE_Y,
  BUILTIN_OFFSET_TORQUE,
  BUILTIN_OFFSET_VELOCITY_X,
  BUILTIN_OFFSET_VELOCITY_Y,
  UICircleDistribution,
  UISpawnCircle,
  UISpawnOffset,
  UISpawnRadialVelocity,
  UISpawnRandomLifetime,
  UISpawnRandomRotation,
  UISpawnRandomScale,
  UISpawnRandomTorque,
  UISpawnRandomVelocity,
  UISpawnRectangle,
} from "../../src/particles/index.js";
import { createBuiltin, readSlot, readSlots, TEST_SALT, writeSlot } from "./helpers.js";

const SAMPLE_COUNT = 1000;
const TOLERANCE = 1e-4;

function expectWithin(values: number[], min: number, max: number): void {
  for (const value of values) {
    expect(value).toBeGreaterThanOrEqual(min - TOLERANCE);
    expect(value).toBeLessThanOrEqual(max + TOLERANCE);
  }
}

/** Checks that each quarter of [min, max] holds 18 to 32 percent of the values */
function expectSpread(values: number[], min: number, max: number): void {
  const quarters = [0, 0, 0, 0];
  for (const value of values) {
    quarters[Math.min(Math.floor(((value - min) / (max - min)) * 4), 3)]++;
  }
  for (const quarter of quarters) {
    expect(quarter).toBeGreaterThan(values.length * 0.18);
    expect(quarter).toBeLessThan(values.length * 0.32);
  }
}

function positionsOf(builtin: ReturnType<typeof createBuiltin>, count: number): number[][] {
  const positions: number[][] = [];
  for (let index = 0; index < count; index++) {
    positions.push([
      readSlot(builtin, index, BUILTIN_OFFSET_POSITION_X),
      readSlot(builtin, index, BUILTIN_OFFSET_POSITION_Y),
    ]);
  }
  return positions;
}

describe("UISpawnRandomLifetime", () => {
  it("sets lifetimes spread uniformly over the range", () => {
    const builtin = createBuiltin(SAMPLE_COUNT);
    new UISpawnRandomLifetime([2, 6]).spawn({ builtin }, 0, SAMPLE_COUNT, TEST_SALT);
    const lifetimes = readSlots(builtin, SAMPLE_COUNT, BUILTIN_OFFSET_LIFETIME);
    expectWithin(lifetimes, 2, 6);
    expectSpread(lifetimes, 2, 6);
  });

  it("writes only the particles of the spawn range", () => {
    const builtin = createBuiltin(6);
    new UISpawnRandomLifetime(3).spawn({ builtin }, 2, 4, TEST_SALT);
    expect(readSlots(builtin, 6, BUILTIN_OFFSET_LIFETIME)).toEqual([1, 1, 3, 3, 1, 1]);
  });

  it("gives the same particles the same values for one salt and other values for another", () => {
    const first = createBuiltin(20);
    const second = createBuiltin(20);
    const other = createBuiltin(20);
    const module = new UISpawnRandomLifetime([1, 9]);
    module.spawn({ builtin: first }, 0, 20, TEST_SALT);
    module.spawn({ builtin: second }, 0, 20, TEST_SALT);
    module.spawn({ builtin: other }, 0, 20, TEST_SALT + 1);
    const values = readSlots(first, 20, BUILTIN_OFFSET_LIFETIME);
    expect(readSlots(second, 20, BUILTIN_OFFSET_LIFETIME)).toEqual(values);
    expect(readSlots(other, 20, BUILTIN_OFFSET_LIFETIME)).not.toEqual(values);
  });

  it("rejects a lifetime that is not positive", () => {
    expect(() => new UISpawnRandomLifetime(0)).toThrow();
    expect(() => new UISpawnRandomLifetime([-1, 1])).toThrow();
    const module = new UISpawnRandomLifetime();
    expect(() => (module.lifetime = { min: 1, max: Number.NaN })).toThrow();
  });
});

describe("UISpawnRandomRotation", () => {
  it("sets rotations within the range", () => {
    const builtin = createBuiltin(SAMPLE_COUNT);
    new UISpawnRandomRotation([-1, 2]).spawn({ builtin }, 0, SAMPLE_COUNT, TEST_SALT);
    const rotations = readSlots(builtin, SAMPLE_COUNT, BUILTIN_OFFSET_ROTATION);
    expectWithin(rotations, -1, 2);
    expectSpread(rotations, -1, 2);
  });

  it("rejects a non-finite rotation", () => {
    expect(() => new UISpawnRandomRotation(Infinity)).toThrow();
    const module = new UISpawnRandomRotation();
    expect(() => (module.rotation = [0, Number.NaN])).toThrow();
  });
});

describe("UISpawnRandomTorque", () => {
  it("sets torques within the range, and a fixed one for a number", () => {
    const builtin = createBuiltin(SAMPLE_COUNT);
    new UISpawnRandomTorque({ min: -3, max: 5 }).spawn({ builtin }, 0, SAMPLE_COUNT, TEST_SALT);
    const torques = readSlots(builtin, SAMPLE_COUNT, BUILTIN_OFFSET_TORQUE);
    expectWithin(torques, -3, 5);
    expectSpread(torques, -3, 5);
    new UISpawnRandomTorque(1.5).spawn({ builtin }, 0, 3, TEST_SALT);
    expect(readSlots(builtin, 3, BUILTIN_OFFSET_TORQUE)).toEqual([1.5, 1.5, 1.5]);
  });

  it("rejects a non-finite torque", () => {
    expect(() => new UISpawnRandomTorque(Number.NaN)).toThrow();
    const module = new UISpawnRandomTorque();
    expect(() => (module.torque = -Infinity)).toThrow();
  });
});

describe("UISpawnRandomScale", () => {
  it("sets a scale from the range with the aspect applied to X", () => {
    const builtin = createBuiltin(SAMPLE_COUNT);
    new UISpawnRandomScale([10, 30], 2).spawn({ builtin }, 0, SAMPLE_COUNT, TEST_SALT);
    const scalesY = readSlots(builtin, SAMPLE_COUNT, BUILTIN_OFFSET_SCALE_Y);
    const scalesX = readSlots(builtin, SAMPLE_COUNT, BUILTIN_OFFSET_SCALE_X);
    expectWithin(scalesY, 10, 30);
    expectSpread(scalesY, 10, 30);
    scalesX.forEach((scale, index) => expect(scale).toBeCloseTo(scalesY[index] * 2, 4));
  });

  it("rejects a scale or an aspect that is not positive", () => {
    expect(() => new UISpawnRandomScale(0)).toThrow();
    expect(() => new UISpawnRandomScale(1, -1)).toThrow();
    const module = new UISpawnRandomScale();
    expect(() => (module.scale = [1, -1])).toThrow();
    expect(() => (module.aspect = 0)).toThrow();
  });
});

describe("UISpawnRandomVelocity", () => {
  it("sets a velocity of a direction and a speed from their ranges", () => {
    const builtin = createBuiltin(SAMPLE_COUNT);
    new UISpawnRandomVelocity([0, Math.PI / 2], [10, 20]).spawn(
      { builtin },
      0,
      SAMPLE_COUNT,
      TEST_SALT,
    );
    const speeds: number[] = [];
    const angles: number[] = [];
    for (let index = 0; index < SAMPLE_COUNT; index++) {
      const velocityX = readSlot(builtin, index, BUILTIN_OFFSET_VELOCITY_X);
      const velocityY = readSlot(builtin, index, BUILTIN_OFFSET_VELOCITY_Y);
      speeds.push(Math.hypot(velocityX, velocityY));
      angles.push(Math.atan2(velocityY, velocityX));
    }
    expectWithin(speeds, 10, 20);
    expectWithin(angles, 0, Math.PI / 2);
    expectSpread(speeds, 10, 20);
    expectSpread(angles, 0, Math.PI / 2);
  });

  it("points a negative speed against the direction", () => {
    const builtin = createBuiltin(1);
    new UISpawnRandomVelocity(0, -5).spawn({ builtin }, 0, 1, TEST_SALT);
    expect(readSlot(builtin, 0, BUILTIN_OFFSET_VELOCITY_X)).toBe(-5);
    expect(readSlot(builtin, 0, BUILTIN_OFFSET_VELOCITY_Y)).toBeCloseTo(0, 6);
  });

  it("rejects a non-finite angle or speed", () => {
    expect(() => new UISpawnRandomVelocity(Number.NaN)).toThrow();
    expect(() => new UISpawnRandomVelocity(0, Infinity)).toThrow();
    const module = new UISpawnRandomVelocity();
    expect(() => (module.angle = [0, Number.NaN])).toThrow();
    expect(() => (module.magnitude = [Number.NaN, 0])).toThrow();
  });
});

describe("UISpawnRectangle", () => {
  it("places particles uniformly within the rectangle", () => {
    const builtin = createBuiltin(SAMPLE_COUNT);
    new UISpawnRectangle([-10, 5], [30, 7]).spawn({ builtin }, 0, SAMPLE_COUNT, TEST_SALT);
    const positionsX = readSlots(builtin, SAMPLE_COUNT, BUILTIN_OFFSET_POSITION_X);
    const positionsY = readSlots(builtin, SAMPLE_COUNT, BUILTIN_OFFSET_POSITION_Y);
    expectWithin(positionsX, -10, 30);
    expectWithin(positionsY, 5, 7);
    expectSpread(positionsX, -10, 30);
    expectSpread(positionsY, 5, 7);
  });

  it("rejects non-finite corners", () => {
    expect(() => new UISpawnRectangle([Number.NaN, 0])).toThrow();
    const module = new UISpawnRectangle();
    expect(() => (module.max = [0, Infinity])).toThrow();
    expect(() => (module.min = Number.NaN)).toThrow();
  });
});

describe("UISpawnOffset", () => {
  it("places every particle of the spawn range at the offset", () => {
    const builtin = createBuiltin(4);
    new UISpawnOffset([3, -2]).spawn({ builtin }, 1, 3);
    expect(positionsOf(builtin, 4)).toEqual([
      [0, 0],
      [3, -2],
      [3, -2],
      [0, 0],
    ]);
  });

  it("rejects a non-finite offset", () => {
    expect(() => new UISpawnOffset(Number.NaN)).toThrow();
    const module = new UISpawnOffset();
    expect(() => (module.offset = [Infinity, 0])).toThrow();
  });
});

describe("UISpawnCircle", () => {
  it("places particles within the ring, uniform by area", () => {
    const builtin = createBuiltin(SAMPLE_COUNT);
    new UISpawnCircle([10, 20]).spawn({ builtin }, 0, SAMPLE_COUNT, TEST_SALT);
    const squaredRadii = positionsOf(builtin, SAMPLE_COUNT).map(([x, y]) => x * x + y * y);
    expectWithin(squaredRadii, 100, 400);
    expectSpread(squaredRadii, 100, 400);
  });

  it("places particles on the arc only", () => {
    const builtin = createBuiltin(SAMPLE_COUNT);
    new UISpawnCircle(5, [0, Math.PI / 2]).spawn({ builtin }, 0, SAMPLE_COUNT, TEST_SALT);
    for (const [x, y] of positionsOf(builtin, SAMPLE_COUNT)) {
      expect(Math.hypot(x, y)).toBeCloseTo(5, 4);
      expect(x).toBeGreaterThanOrEqual(-TOLERANCE);
      expect(y).toBeGreaterThanOrEqual(-TOLERANCE);
    }
  });

  it("spaces the particles of one spawn call evenly around a full circle", () => {
    const builtin = createBuiltin(8);
    new UISpawnCircle(10, [-Math.PI, Math.PI], UICircleDistribution.EVEN).spawn(
      { builtin },
      4,
      8,
      TEST_SALT,
    );
    const angles = positionsOf(builtin, 8)
      .slice(4)
      .map(([x, y]) => Math.atan2(y, x));
    const sorted = [...angles].sort((first, second) => first - second);
    const gaps = sorted.map((angle, index) =>
      index + 1 < sorted.length ? sorted[index + 1] - angle : sorted[0] + Math.PI * 2 - angle,
    );
    for (const gap of gaps) {
      expect(gap).toBeCloseTo(Math.PI / 2, 4);
    }
  });

  it("rejects a negative radius and a non-finite arc", () => {
    expect(() => new UISpawnCircle(-1)).toThrow();
    expect(() => new UISpawnCircle(1, Number.NaN)).toThrow();
    const module = new UISpawnCircle();
    expect(() => (module.radius = [-1, 2])).toThrow();
    expect(() => (module.arc = [0, Infinity])).toThrow();
  });
});

describe("UISpawnRadialVelocity", () => {
  it("points the velocity from the center through the spawn position", () => {
    const builtin = createBuiltin(3);
    writeSlot(builtin, 0, BUILTIN_OFFSET_POSITION_X, 13);
    writeSlot(builtin, 0, BUILTIN_OFFSET_POSITION_Y, 4);
    writeSlot(builtin, 1, BUILTIN_OFFSET_POSITION_X, 10);
    writeSlot(builtin, 1, BUILTIN_OFFSET_POSITION_Y, 1);
    new UISpawnRadialVelocity(10, [10, 0]).spawn({ builtin }, 0, 2, TEST_SALT);
    expect(readSlot(builtin, 0, BUILTIN_OFFSET_VELOCITY_X)).toBeCloseTo(6, 5);
    expect(readSlot(builtin, 0, BUILTIN_OFFSET_VELOCITY_Y)).toBeCloseTo(8, 5);
    expect(readSlot(builtin, 1, BUILTIN_OFFSET_VELOCITY_X)).toBeCloseTo(0, 5);
    expect(readSlot(builtin, 1, BUILTIN_OFFSET_VELOCITY_Y)).toBeCloseTo(10, 5);
    expect(readSlot(builtin, 2, BUILTIN_OFFSET_VELOCITY_X)).toBe(0);
  });

  it("points a negative speed toward the center", () => {
    const builtin = createBuiltin(1);
    writeSlot(builtin, 0, BUILTIN_OFFSET_POSITION_X, -4);
    new UISpawnRadialVelocity(-3).spawn({ builtin }, 0, 1, TEST_SALT);
    expect(readSlot(builtin, 0, BUILTIN_OFFSET_VELOCITY_X)).toBe(3);
  });

  it("gives a particle at the center a random direction at the speed", () => {
    const count = 200;
    const builtin = createBuiltin(count);
    new UISpawnRadialVelocity([5, 6]).spawn({ builtin }, 0, count, TEST_SALT);
    const angles: number[] = [];
    for (let index = 0; index < count; index++) {
      const velocityX = readSlot(builtin, index, BUILTIN_OFFSET_VELOCITY_X);
      const velocityY = readSlot(builtin, index, BUILTIN_OFFSET_VELOCITY_Y);
      const speed = Math.hypot(velocityX, velocityY);
      expect(speed).toBeGreaterThanOrEqual(5 - TOLERANCE);
      expect(speed).toBeLessThanOrEqual(6 + TOLERANCE);
      angles.push(Math.atan2(velocityY, velocityX));
    }
    expectSpread(angles, -Math.PI, Math.PI);
  });

  it("rejects a non-finite speed or center", () => {
    expect(() => new UISpawnRadialVelocity(Number.NaN)).toThrow();
    const module = new UISpawnRadialVelocity();
    expect(() => (module.center = [0, Infinity])).toThrow();
    expect(() => (module.magnitude = [0, Number.NaN])).toThrow();
  });
});

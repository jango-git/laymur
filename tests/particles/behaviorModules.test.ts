import { describe, expect, it } from "vitest";

import {
  BUILTIN_OFFSET_AGE,
  BUILTIN_OFFSET_LIFETIME,
  BUILTIN_OFFSET_POSITION_X,
  BUILTIN_OFFSET_POSITION_Y,
  BUILTIN_OFFSET_ROTATION,
  BUILTIN_OFFSET_SCALE_X,
  BUILTIN_OFFSET_SCALE_Y,
  BUILTIN_OFFSET_TORQUE,
  BUILTIN_OFFSET_VELOCITY_X,
  BUILTIN_OFFSET_VELOCITY_Y,
  UIBehaviorAlignToVelocity,
  UIBehaviorBounce,
  UIBehaviorDirectionalGravity,
  UIBehaviorOrbit,
  UIBehaviorPointGravity,
  UIBehaviorScaleOscillation,
  UIBehaviorScaleOverLife,
  UIBehaviorSeek,
  UIBehaviorTorqueDamping,
  UIBehaviorTorqueNoise,
  UIBehaviorVelocityDamping,
  UIBehaviorVelocityNoise,
  UIEasing,
} from "../../src/particles/index.js";
import { createBuiltin, readSlot, readSlots, TEST_SALT, writeSlot } from "./helpers.js";

const PRECISION = 4;

function setPosition(
  builtin: ReturnType<typeof createBuiltin>,
  index: number,
  x: number,
  y: number,
): void {
  writeSlot(builtin, index, BUILTIN_OFFSET_POSITION_X, x);
  writeSlot(builtin, index, BUILTIN_OFFSET_POSITION_Y, y);
}

function setVelocity(
  builtin: ReturnType<typeof createBuiltin>,
  index: number,
  x: number,
  y: number,
): void {
  writeSlot(builtin, index, BUILTIN_OFFSET_VELOCITY_X, x);
  writeSlot(builtin, index, BUILTIN_OFFSET_VELOCITY_Y, y);
}

function positionOf(builtin: ReturnType<typeof createBuiltin>, index: number): [number, number] {
  return [
    readSlot(builtin, index, BUILTIN_OFFSET_POSITION_X),
    readSlot(builtin, index, BUILTIN_OFFSET_POSITION_Y),
  ];
}

function velocityOf(builtin: ReturnType<typeof createBuiltin>, index: number): [number, number] {
  return [
    readSlot(builtin, index, BUILTIN_OFFSET_VELOCITY_X),
    readSlot(builtin, index, BUILTIN_OFFSET_VELOCITY_Y),
  ];
}

describe("UIBehaviorDirectionalGravity", () => {
  it("adds the acceleration times the frame step to the velocity of every live particle", () => {
    const builtin = createBuiltin(3);
    setVelocity(builtin, 0, 1, 2);
    new UIBehaviorDirectionalGravity({ x: 10, y: -20 }).update({ builtin }, 2, 0.5);
    expect(velocityOf(builtin, 0)).toEqual([6, -8]);
    expect(velocityOf(builtin, 1)).toEqual([5, -10]);
    expect(velocityOf(builtin, 2)).toEqual([0, 0]);
  });

  it("takes a number as the same acceleration on both axes", () => {
    const gravity = new UIBehaviorDirectionalGravity(3);
    expect(gravity.direction).toEqual({ x: 3, y: 3 });
    gravity.direction = [1, -1];
    expect(gravity.direction).toEqual({ x: 1, y: -1 });
  });

  it("rejects a non-finite acceleration", () => {
    expect(() => new UIBehaviorDirectionalGravity({ x: Number.NaN, y: 0 })).toThrow();
    const gravity = new UIBehaviorDirectionalGravity(0);
    expect(() => (gravity.direction = [0, Infinity])).toThrow();
  });
});

describe("UIBehaviorVelocityDamping", () => {
  it("scales the velocity by the kept share raised to the frame step", () => {
    const builtin = createBuiltin(1);
    setVelocity(builtin, 0, 8, -4);
    new UIBehaviorVelocityDamping(0.75).update({ builtin }, 1, 0.5, TEST_SALT);
    expect(velocityOf(builtin, 0)).toEqual([4, -2]);
  });

  it("damps by the same amount over one long frame as over many short ones", () => {
    const long = createBuiltin(1);
    const short = createBuiltin(1);
    setVelocity(long, 0, 100, 50);
    setVelocity(short, 0, 100, 50);
    const damping = new UIBehaviorVelocityDamping(0.6);
    damping.update({ builtin: long }, 1, 1, TEST_SALT);
    for (let frame = 0; frame < 10; frame++) {
      damping.update({ builtin: short }, 1, 0.1, TEST_SALT);
    }
    expect(velocityOf(short, 0)[0]).toBeCloseTo(velocityOf(long, 0)[0], PRECISION);
    expect(velocityOf(short, 0)[1]).toBeCloseTo(velocityOf(long, 0)[1], PRECISION);
  });

  it("stops particles at damping 1 and keeps them at damping 0", () => {
    const builtin = createBuiltin(1);
    setVelocity(builtin, 0, 3, 4);
    new UIBehaviorVelocityDamping(0).update({ builtin }, 1, 0.3, TEST_SALT);
    expect(velocityOf(builtin, 0)).toEqual([3, 4]);
    new UIBehaviorVelocityDamping(1).update({ builtin }, 1, 0.3, TEST_SALT);
    expect(velocityOf(builtin, 0)).toEqual([0, 0]);
  });

  it("damps each particle by a value of the range, constant over its life", () => {
    const count = 50;
    const builtin = createBuiltin(count);
    const damping = new UIBehaviorVelocityDamping([0.2, 0.8]);
    for (let index = 0; index < count; index++) {
      setVelocity(builtin, index, 1, 0);
    }
    damping.update({ builtin }, count, 1, TEST_SALT);
    const kept = readSlots(builtin, count, BUILTIN_OFFSET_VELOCITY_X);
    for (const value of kept) {
      expect(value).toBeGreaterThanOrEqual(0.2 - 1e-6);
      expect(value).toBeLessThanOrEqual(0.8 + 1e-6);
    }
    expect(new Set(kept).size).toBeGreaterThan(count / 2);
    damping.update({ builtin }, count, 1, TEST_SALT);
    readSlots(builtin, count, BUILTIN_OFFSET_VELOCITY_X).forEach((value, index) => {
      expect(value).toBeCloseTo(kept[index] * kept[index], 6);
    });
  });

  it("rejects damping outside 0 to 1", () => {
    expect(() => new UIBehaviorVelocityDamping(1.5)).toThrow();
    expect(() => new UIBehaviorVelocityDamping([-0.1, 0.5])).toThrow();
    const damping = new UIBehaviorVelocityDamping(0.5);
    expect(() => (damping.damping = { min: 0, max: 2 })).toThrow();
  });
});

describe("UIBehaviorTorqueDamping", () => {
  it("scales the torque by the kept share raised to the frame step and leaves the velocity", () => {
    const builtin = createBuiltin(1);
    writeSlot(builtin, 0, BUILTIN_OFFSET_TORQUE, 8);
    setVelocity(builtin, 0, 5, 5);
    new UIBehaviorTorqueDamping(0.75).update({ builtin }, 1, 0.5, TEST_SALT);
    expect(readSlot(builtin, 0, BUILTIN_OFFSET_TORQUE)).toBe(4);
    expect(velocityOf(builtin, 0)).toEqual([5, 5]);
  });

  it("rejects damping outside 0 to 1", () => {
    expect(() => new UIBehaviorTorqueDamping(-1)).toThrow();
    const damping = new UIBehaviorTorqueDamping(0);
    expect(() => (damping.damping = 1.01)).toThrow();
  });
});

describe("UIBehaviorBounce", () => {
  it("puts a particle behind the line back on it and reflects its velocity scaled by restitution", () => {
    const builtin = createBuiltin(1);
    setPosition(builtin, 0, 3, -2);
    setVelocity(builtin, 0, 0, -10);
    new UIBehaviorBounce({ x: 0, y: 0 }, { x: 0, y: 1 }, 0.5, 0).update({ builtin }, 1, 0.1);
    expect(positionOf(builtin, 0)).toEqual([3, 0]);
    expect(velocityOf(builtin, 0)).toEqual([0, 5]);
  });

  it("leaves particles on the free side untouched", () => {
    const builtin = createBuiltin(2);
    setPosition(builtin, 0, 0, 5);
    setVelocity(builtin, 0, 1, -1);
    setPosition(builtin, 1, 0, 0);
    setVelocity(builtin, 1, 2, -3);
    new UIBehaviorBounce(0).update({ builtin }, 2, 0.1);
    expect(positionOf(builtin, 0)).toEqual([0, 5]);
    expect(velocityOf(builtin, 0)).toEqual([1, -1]);
    expect(velocityOf(builtin, 1)).toEqual([2, -3]);
  });

  it("decays the velocity along the line by the friction while in contact", () => {
    const builtin = createBuiltin(1);
    setPosition(builtin, 0, 0, -1);
    setVelocity(builtin, 0, 8, -2);
    new UIBehaviorBounce(0, { x: 0, y: 1 }, 1, 0.75).update({ builtin }, 1, 0.5);
    expect(velocityOf(builtin, 0)).toEqual([4, 2]);
  });

  it("keeps the velocity of a particle behind the line that already moves away from it", () => {
    const builtin = createBuiltin(1);
    setPosition(builtin, 0, 0, -1);
    setVelocity(builtin, 0, 0, 3);
    new UIBehaviorBounce(0, { x: 0, y: 1 }, 0.5, 0).update({ builtin }, 1, 0.1);
    expect(velocityOf(builtin, 0)).toEqual([0, 3]);
  });

  it("bounces off a tilted line through a point, with the normal normalized", () => {
    const builtin = createBuiltin(1);
    setPosition(builtin, 0, 9, 10);
    setVelocity(builtin, 0, -4, 0);
    const bounce = new UIBehaviorBounce({ x: 10, y: 10 }, { x: 3, y: 4 }, 1, 0);
    expect(bounce.normal.x).toBeCloseTo(0.6, 12);
    expect(bounce.normal.y).toBeCloseTo(0.8, 12);
    bounce.update({ builtin }, 1, 0.1);
    const [x, y] = positionOf(builtin, 0);
    expect((x - 10) * 0.6 + (y - 10) * 0.8).toBeCloseTo(0, PRECISION);
    const [velocityX, velocityY] = velocityOf(builtin, 0);
    expect(Math.hypot(velocityX, velocityY)).toBeCloseTo(4, PRECISION);
    expect(velocityX * 0.6 + velocityY * 0.8).toBeCloseTo(2.4, PRECISION);
  });

  it("rejects a zero normal and restitution or friction outside 0 to 1", () => {
    expect(() => new UIBehaviorBounce(0, 0)).toThrow();
    expect(() => new UIBehaviorBounce(0, { x: 0, y: 1 }, 1.5)).toThrow();
    expect(() => new UIBehaviorBounce(0, { x: 0, y: 1 }, 0.5, -0.1)).toThrow();
    const bounce = new UIBehaviorBounce(0);
    expect(() => (bounce.normal = [0, 0])).toThrow();
    expect(() => (bounce.point = [Number.NaN, 0])).toThrow();
    expect(() => (bounce.restitution = 2)).toThrow();
    expect(() => (bounce.friction = -1)).toThrow();
  });
});

describe("UIBehaviorPointGravity", () => {
  it("accelerates a particle toward the center by strength over distance to the exponent", () => {
    const builtin = createBuiltin(1);
    setPosition(builtin, 0, 10, 0);
    new UIBehaviorPointGravity({ x: 0, y: 0 }, 400, 2, 1).update({ builtin }, 1, 0.5, TEST_SALT);
    expect(velocityOf(builtin, 0)).toEqual([-2, 0]);
  });

  it("leaves particles closer than the threshold untouched", () => {
    const builtin = createBuiltin(1);
    setPosition(builtin, 0, 3, 4);
    setVelocity(builtin, 0, 1, 1);
    new UIBehaviorPointGravity(0, 1000, 2, 6).update({ builtin }, 1, 1, TEST_SALT);
    expect(velocityOf(builtin, 0)).toEqual([1, 1]);
  });

  it("pushes particles away with a negative strength", () => {
    const builtin = createBuiltin(1);
    setPosition(builtin, 0, 0, -2);
    new UIBehaviorPointGravity(0, -8, 1, 1).update({ builtin }, 1, 1, TEST_SALT);
    expect(velocityOf(builtin, 0)).toEqual([0, -4]);
  });

  it("rejects a threshold that is not positive", () => {
    expect(() => new UIBehaviorPointGravity(0, 1, 2, 0)).toThrow();
    const gravity = new UIBehaviorPointGravity(0, 1);
    expect(() => (gravity.threshold = [-1, 1])).toThrow();
    expect(() => (gravity.strength = Number.NaN)).toThrow();
    expect(() => (gravity.exponent = Infinity)).toThrow();
    expect(() => (gravity.center = [0, Number.NaN])).toThrow();
  });
});

describe("UIBehaviorOrbit", () => {
  it("rotates position and velocity around the center by the angular speed times the step", () => {
    const builtin = createBuiltin(1);
    setPosition(builtin, 0, 12, 5);
    setVelocity(builtin, 0, 3, 0);
    new UIBehaviorOrbit(Math.PI, { x: 10, y: 5 }).update({ builtin }, 1, 0.5, TEST_SALT);
    const [x, y] = positionOf(builtin, 0);
    expect(x).toBeCloseTo(10, PRECISION);
    expect(y).toBeCloseTo(7, PRECISION);
    const [velocityX, velocityY] = velocityOf(builtin, 0);
    expect(velocityX).toBeCloseTo(0, PRECISION);
    expect(velocityY).toBeCloseTo(3, PRECISION);
  });

  it("keeps the distance to the center and the speed", () => {
    const count = 20;
    const builtin = createBuiltin(count);
    for (let index = 0; index < count; index++) {
      setPosition(builtin, index, index - 7, 3 - index);
      setVelocity(builtin, index, index, 1);
    }
    new UIBehaviorOrbit([-2, 5], 1).update({ builtin }, count, 0.37, TEST_SALT);
    for (let index = 0; index < count; index++) {
      const [x, y] = positionOf(builtin, index);
      expect(Math.hypot(x - 1, y - 1)).toBeCloseTo(Math.hypot(index - 8, 2 - index), PRECISION);
      const [velocityX, velocityY] = velocityOf(builtin, index);
      expect(Math.hypot(velocityX, velocityY)).toBeCloseTo(Math.hypot(index, 1), PRECISION);
    }
  });

  it("rejects a non-finite angular speed or center", () => {
    expect(() => new UIBehaviorOrbit(Number.NaN)).toThrow();
    const orbit = new UIBehaviorOrbit(1);
    expect(() => (orbit.center = [Infinity, 0])).toThrow();
    expect(() => (orbit.angularSpeed = [0, Number.NaN])).toThrow();
  });
});

describe("UIBehaviorSeek", () => {
  it("brings a particle onto the target at the end of its life", () => {
    const builtin = createBuiltin(1);
    writeSlot(builtin, 0, BUILTIN_OFFSET_LIFETIME, 1);
    setPosition(builtin, 0, 0, 0);
    setVelocity(builtin, 0, 0, 50);
    const seek = new UIBehaviorSeek({ x: 100, y: -40 });
    const step = 0.05;
    for (let frame = 0; frame < 20; frame++) {
      writeSlot(builtin, 0, BUILTIN_OFFSET_AGE, frame * step);
      seek.update({ builtin }, 1, step);
      const [x, y] = positionOf(builtin, 0);
      const [velocityX, velocityY] = velocityOf(builtin, 0);
      setPosition(builtin, 0, x + velocityX * step, y + velocityY * step);
    }
    const [x, y] = positionOf(builtin, 0);
    expect(x).toBeCloseTo(100, 2);
    expect(y).toBeCloseTo(-40, 2);
  });

  it("lands a particle in its last frame on the target, whatever its velocity", () => {
    const builtin = createBuiltin(1);
    writeSlot(builtin, 0, BUILTIN_OFFSET_LIFETIME, 1);
    writeSlot(builtin, 0, BUILTIN_OFFSET_AGE, 0.95);
    setPosition(builtin, 0, 10, 10);
    setVelocity(builtin, 0, 999, 999);
    const step = 0.125;
    new UIBehaviorSeek([20, 0]).update({ builtin }, 1, step);
    const [velocityX, velocityY] = velocityOf(builtin, 0);
    expect(10 + velocityX * step).toBeCloseTo(20, PRECISION);
    expect(10 + velocityY * step).toBeCloseTo(0, PRECISION);
  });

  it("leaves a particle alone before the delay share of its life", () => {
    const builtin = createBuiltin(1);
    writeSlot(builtin, 0, BUILTIN_OFFSET_LIFETIME, 2);
    writeSlot(builtin, 0, BUILTIN_OFFSET_AGE, 0.9);
    setVelocity(builtin, 0, 7, 0);
    new UIBehaviorSeek(100, 0.5).update({ builtin }, 1, 0.1);
    expect(velocityOf(builtin, 0)).toEqual([7, 0]);
  });

  it("rejects a delay outside 0 to 1 and a non-finite target", () => {
    expect(() => new UIBehaviorSeek(0, 1.1)).toThrow();
    expect(() => new UIBehaviorSeek([Number.NaN, 0])).toThrow();
    const seek = new UIBehaviorSeek(0);
    expect(() => (seek.delay = -0.1)).toThrow();
    expect(() => (seek.target = [0, Infinity])).toThrow();
  });
});

describe("UIBehaviorScaleOverLife", () => {
  function scaleAt(module: UIBehaviorScaleOverLife, age: number, lifetime = 1): [number, number] {
    const builtin = createBuiltin(1);
    writeSlot(builtin, 0, BUILTIN_OFFSET_LIFETIME, lifetime);
    writeSlot(builtin, 0, BUILTIN_OFFSET_AGE, age);
    module.update({ builtin }, 1, 0, TEST_SALT);
    return [
      readSlot(builtin, 0, BUILTIN_OFFSET_SCALE_X),
      readSlot(builtin, 0, BUILTIN_OFFSET_SCALE_Y),
    ];
  }

  it("interpolates linearly between the anchors spread evenly over the life", () => {
    const module = new UIBehaviorScaleOverLife([0, 10, 4]);
    expect(scaleAt(module, 0)).toEqual([0, 0]);
    expect(scaleAt(module, 0.25)).toEqual([5, 5]);
    expect(scaleAt(module, 0.5)).toEqual([10, 10]);
    expect(scaleAt(module, 0.75)).toEqual([7, 7]);
    expect(scaleAt(module, 1)).toEqual([4, 4]);
  });

  it("measures the life share against the lifetime of the particle", () => {
    const module = new UIBehaviorScaleOverLife([0, 8]);
    expect(scaleAt(module, 1, 4)).toEqual([2, 2]);
  });

  it("holds the last anchor once the particle outlives its lifetime", () => {
    const module = new UIBehaviorScaleOverLife([2, 6]);
    expect(scaleAt(module, 3)).toEqual([6, 6]);
  });

  it("applies the aspect to the X scale", () => {
    const module = new UIBehaviorScaleOverLife([4, 4], 2);
    expect(scaleAt(module, 0.5)).toEqual([8, 4]);
  });

  it("eases within each span", () => {
    expect(scaleAt(new UIBehaviorScaleOverLife([0, 4], 1, UIEasing.IN), 0.5)).toEqual([1, 1]);
    expect(scaleAt(new UIBehaviorScaleOverLife([0, 4], 1, UIEasing.OUT), 0.5)).toEqual([3, 3]);
    expect(scaleAt(new UIBehaviorScaleOverLife([0, 4], 1, UIEasing.IN_OUT), 0.25)).toEqual([
      0.625, 0.625,
    ]);
    expect(scaleAt(new UIBehaviorScaleOverLife([0, 4, 0], 1, UIEasing.IN), 0.75)).toEqual([3, 3]);
  });

  it("picks scales of each anchor range per particle, the same on every frame at one age", () => {
    const count = 40;
    const builtin = createBuiltin(count);
    for (let index = 0; index < count; index++) {
      writeSlot(builtin, index, BUILTIN_OFFSET_AGE, 0);
    }
    const module = new UIBehaviorScaleOverLife([
      [10, 20],
      [100, 200],
    ]);
    module.update({ builtin }, count, 0, TEST_SALT);
    const atBirth = readSlots(builtin, count, BUILTIN_OFFSET_SCALE_Y);
    for (let index = 0; index < count; index++) {
      writeSlot(builtin, index, BUILTIN_OFFSET_AGE, 1);
    }
    module.update({ builtin }, count, 0, TEST_SALT);
    const atDeath = readSlots(builtin, count, BUILTIN_OFFSET_SCALE_Y);
    atBirth.forEach((value, index) => {
      expect(value).toBeGreaterThanOrEqual(10);
      expect(value).toBeLessThanOrEqual(20);
      expect(atDeath[index]).toBeGreaterThanOrEqual(100);
      expect(atDeath[index]).toBeLessThanOrEqual(200);
    });
    expect(new Set(atBirth).size).toBeGreaterThan(count / 2);
    module.update({ builtin }, count, 0, TEST_SALT);
    expect(readSlots(builtin, count, BUILTIN_OFFSET_SCALE_Y)).toEqual(atDeath);
  });

  it("rejects fewer than two anchors, negative scales and an aspect that is not positive", () => {
    expect(() => new UIBehaviorScaleOverLife([1])).toThrow();
    expect(() => new UIBehaviorScaleOverLife([1, -1])).toThrow();
    expect(() => new UIBehaviorScaleOverLife([1, 1], 0)).toThrow();
    const module = new UIBehaviorScaleOverLife([1, 1]);
    expect(() => (module.aspect = -2)).toThrow();
  });
});

describe("UIBehaviorScaleOscillation", () => {
  it("derives the oscillating axis from the other one within full and mirrored scale", () => {
    const count = 30;
    const builtin = createBuiltin(count);
    for (let index = 0; index < count; index++) {
      writeSlot(builtin, index, BUILTIN_OFFSET_SCALE_Y, 10);
      writeSlot(builtin, index, BUILTIN_OFFSET_AGE, index * 0.037);
    }
    new UIBehaviorScaleOscillation("x", [0.5, 3], 1, 2).update({ builtin }, count, 0, TEST_SALT);
    const scales = readSlots(builtin, count, BUILTIN_OFFSET_SCALE_X);
    for (const scale of scales) {
      expect(scale).toBeGreaterThanOrEqual(-20 - 1e-4);
      expect(scale).toBeLessThanOrEqual(20 + 1e-4);
    }
    expect(scales.some((scale) => scale < 0)).toBe(true);
    expect(readSlots(builtin, count, BUILTIN_OFFSET_SCALE_Y).every((scale) => scale === 10)).toBe(
      true,
    );
  });

  it("keeps the scale at depth 0 and never turns it negative at depth 0.5", () => {
    const count = 30;
    const still = createBuiltin(count);
    const half = createBuiltin(count);
    for (let index = 0; index < count; index++) {
      for (const builtin of [still, half]) {
        writeSlot(builtin, index, BUILTIN_OFFSET_SCALE_X, 6);
        writeSlot(builtin, index, BUILTIN_OFFSET_AGE, index * 0.05);
      }
    }
    new UIBehaviorScaleOscillation("y", 2, 0, 3).update({ builtin: still }, count, 0, TEST_SALT);
    new UIBehaviorScaleOscillation("y", 2, 0.5, 3).update({ builtin: half }, count, 0, TEST_SALT);
    for (const scale of readSlots(still, count, BUILTIN_OFFSET_SCALE_Y)) {
      expect(scale).toBeCloseTo(2, 5);
    }
    for (const scale of readSlots(half, count, BUILTIN_OFFSET_SCALE_Y)) {
      expect(scale).toBeGreaterThanOrEqual(-1e-6);
      expect(scale).toBeLessThanOrEqual(2 + 1e-6);
    }
  });

  it("repeats the scale after one period of a fixed frequency", () => {
    const builtin = createBuiltin(1);
    writeSlot(builtin, 0, BUILTIN_OFFSET_AGE, 0.3);
    new UIBehaviorScaleOscillation("x", 2).update({ builtin }, 1, 0, TEST_SALT);
    const first = readSlot(builtin, 0, BUILTIN_OFFSET_SCALE_X);
    const second = createBuiltin(1);
    writeSlot(second, 0, BUILTIN_OFFSET_AGE, 0.8);
    new UIBehaviorScaleOscillation("x", 2).update({ builtin: second }, 1, 0, TEST_SALT);
    expect(readSlot(second, 0, BUILTIN_OFFSET_SCALE_X)).toBeCloseTo(first, PRECISION);
  });

  it("rejects negative frequency or depth and an aspect that is not positive", () => {
    expect(() => new UIBehaviorScaleOscillation("x", -1)).toThrow();
    expect(() => new UIBehaviorScaleOscillation("x", 1, -0.5)).toThrow();
    expect(() => new UIBehaviorScaleOscillation("x", 1, 1, 0)).toThrow();
    const module = new UIBehaviorScaleOscillation("y", 1);
    expect(() => (module.frequency = [0, -1])).toThrow();
    expect(() => (module.depth = Number.NaN)).toThrow();
  });
});

describe("UIBehaviorAlignToVelocity", () => {
  it("turns the particle along its velocity and stretches it with speed", () => {
    const builtin = createBuiltin(1);
    writeSlot(builtin, 0, BUILTIN_OFFSET_SCALE_Y, 4);
    setVelocity(builtin, 0, 0, 10);
    new UIBehaviorAlignToVelocity(0.5, 2, 0.25).update({ builtin }, 1);
    expect(readSlot(builtin, 0, BUILTIN_OFFSET_ROTATION)).toBeCloseTo(Math.PI / 2 + 0.25, 5);
    expect(readSlot(builtin, 0, BUILTIN_OFFSET_SCALE_X)).toBe(13);
    expect(readSlot(builtin, 0, BUILTIN_OFFSET_SCALE_Y)).toBe(4);
  });

  it("keeps the rotation of a particle at rest", () => {
    const builtin = createBuiltin(1);
    writeSlot(builtin, 0, BUILTIN_OFFSET_ROTATION, 1.25);
    new UIBehaviorAlignToVelocity(3).update({ builtin }, 1);
    expect(readSlot(builtin, 0, BUILTIN_OFFSET_ROTATION)).toBe(1.25);
    expect(readSlot(builtin, 0, BUILTIN_OFFSET_SCALE_X)).toBe(1);
  });

  it("rejects a negative stretch, an aspect that is not positive and a non-finite offset", () => {
    expect(() => new UIBehaviorAlignToVelocity(-1)).toThrow();
    expect(() => new UIBehaviorAlignToVelocity(0, 0)).toThrow();
    expect(() => new UIBehaviorAlignToVelocity(0, 1, Number.NaN)).toThrow();
    const module = new UIBehaviorAlignToVelocity();
    expect(() => (module.stretch = -0.1)).toThrow();
    expect(() => (module.aspect = -1)).toThrow();
    expect(() => (module.rotationOffset = Infinity)).toThrow();
  });
});

describe("UIBehaviorVelocityNoise", () => {
  function runNoise(module: UIBehaviorVelocityNoise, deltaTime: number): number[] {
    const count = 25;
    const builtin = createBuiltin(count);
    for (let index = 0; index < count; index++) {
      setPosition(builtin, index, index * 37, index * -19);
    }
    module.update({ builtin }, count, deltaTime, TEST_SALT);
    return [
      ...readSlots(builtin, count, BUILTIN_OFFSET_VELOCITY_X),
      ...readSlots(builtin, count, BUILTIN_OFFSET_VELOCITY_Y),
    ];
  }

  it("changes the velocity by at most strength times the frame step, as a function of position", () => {
    const velocities = runNoise(new UIBehaviorVelocityNoise(0.01, 100), 0.1);
    for (const value of velocities) {
      expect(Math.abs(value)).toBeLessThanOrEqual(10 + 1e-4);
    }
    expect(velocities.some((value) => value !== 0)).toBe(true);
    expect(runNoise(new UIBehaviorVelocityNoise(0.01, 100), 0.1)).toEqual(velocities);
  });

  it("scales the change with the frame step and does nothing at strength 0", () => {
    const short = runNoise(new UIBehaviorVelocityNoise(0.01, 100), 0.05);
    const long = runNoise(new UIBehaviorVelocityNoise(0.01, 100), 0.1);
    short.forEach((value, index) => expect(value * 2).toBeCloseTo(long[index], PRECISION));
    expect(runNoise(new UIBehaviorVelocityNoise(0.01, 0), 0.1).every((value) => value === 0)).toBe(
      true,
    );
  });

  it("rejects a scale that is not positive and a negative strength", () => {
    expect(() => new UIBehaviorVelocityNoise(0)).toThrow();
    expect(() => new UIBehaviorVelocityNoise(0.01, -1)).toThrow();
    const module = new UIBehaviorVelocityNoise();
    expect(() => (module.scale = [-1, 1])).toThrow();
    expect(() => (module.strength = [0, Number.NaN])).toThrow();
  });
});

describe("UIBehaviorTorqueNoise", () => {
  function runNoise(module: UIBehaviorTorqueNoise, deltaTime: number): number[] {
    const count = 25;
    const builtin = createBuiltin(count);
    for (let index = 0; index < count; index++) {
      setPosition(builtin, index, index * 41, index * 23);
    }
    module.update({ builtin }, count, deltaTime, TEST_SALT);
    return readSlots(builtin, count, BUILTIN_OFFSET_TORQUE);
  }

  it("changes the torque by at most strength times the frame step, as a function of position", () => {
    const torques = runNoise(new UIBehaviorTorqueNoise(0.01, [5, 20]), 0.5);
    for (const value of torques) {
      expect(Math.abs(value)).toBeLessThanOrEqual(10 + 1e-4);
    }
    expect(torques.some((value) => value !== 0)).toBe(true);
    expect(runNoise(new UIBehaviorTorqueNoise(0.01, [5, 20]), 0.5)).toEqual(torques);
  });

  it("rejects a scale that is not positive and a negative strength", () => {
    expect(() => new UIBehaviorTorqueNoise(0, 1)).toThrow();
    expect(() => new UIBehaviorTorqueNoise(0.01, -1)).toThrow();
    const module = new UIBehaviorTorqueNoise(0.01, 1);
    expect(() => (module.scale = 0)).toThrow();
    expect(() => (module.strength = -2)).toThrow();
  });
});

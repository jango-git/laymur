import { describe, expect, it } from "vitest";

import type { UIEmitterPlayOptions } from "../../src/particles/elements/UIEmitter.Internal.js";
import { UIEmissionSchedule } from "../../src/particles/elements/UIEmitter.Schedule.js";

interface SpawnCall {
  count: number;
  firstMoment: number;
  interval: number;
}

interface Recorder {
  schedule: UIEmissionSchedule;
  calls: SpawnCall[];
  advance: (deltaTime: number, distance?: number) => SpawnCall[];
}

function createRecorder(rate: number, options: Partial<UIEmitterPlayOptions> = {}): Recorder {
  const schedule = new UIEmissionSchedule();
  schedule.start(rate, options);
  const calls: SpawnCall[] = [];
  const advance = (deltaTime: number, distance = 0): SpawnCall[] => {
    const frameCalls: SpawnCall[] = [];
    schedule.advance(deltaTime, distance, (count, firstMoment, interval) => {
      frameCalls.push({ count, firstMoment, interval });
    });
    calls.push(...frameCalls);
    return frameCalls;
  };
  return { schedule, calls, advance };
}

function totalCount(calls: SpawnCall[]): number {
  return calls.reduce((sum, call) => sum + call.count, 0);
}

/** Moments of every particle of the calls, each from the start of its frame */
function momentsOf(calls: SpawnCall[]): number[] {
  const moments: number[] = [];
  for (const { count, firstMoment, interval } of calls) {
    for (let index = 0; index < count; index++) {
      moments.push(firstMoment + index * interval);
    }
  }
  return moments;
}

describe("UIEmissionSchedule", () => {
  it("emits nothing before it is started", () => {
    const schedule = new UIEmissionSchedule();
    let spawned = 0;
    schedule.advance(1, 0, (count) => (spawned += count));
    expect(spawned).toBe(0);
    expect(schedule.isPlaying).toBe(false);
  });

  it("emits one particle at the end of a frame that lasts one period", () => {
    const { advance } = createRecorder(10);
    const calls = advance(0.1);
    expect(calls).toHaveLength(1);
    expect(calls[0].count).toBe(1);
    expect(calls[0].firstMoment).toBeCloseTo(0.1, 12);
  });

  it("spreads the particles of a frame evenly over it", () => {
    const { advance } = createRecorder(40);
    const [call] = advance(0.1);
    expect(call.count).toBe(4);
    expect(call.interval).toBeCloseTo(0.025, 12);
    expect(momentsOf([call])).toEqual([
      expect.closeTo(0.025, 12),
      expect.closeTo(0.05, 12),
      expect.closeTo(0.075, 12),
      expect.closeTo(0.1, 12),
    ]);
  });

  it("carries the fractional remainder over to the next frames", () => {
    const { advance, calls } = createRecorder(8);
    const counts: number[] = [];
    for (let frame = 0; frame < 6; frame++) {
      counts.push(totalCount(advance(0.0625)));
    }
    expect(counts).toEqual([0, 1, 0, 1, 0, 1]);
    for (let frame = 6; frame < 32; frame++) {
      advance(0.0625);
    }
    expect(totalCount(calls)).toBe(16);
  });

  it("starts a frame after a remainder with the particle due within it", () => {
    const { advance } = createRecorder(25);
    const first = advance(0.1);
    expect(first[0].count).toBe(2);
    const second = advance(0.1);
    expect(second[0].count).toBe(3);
    expect(momentsOf(second)).toEqual([
      expect.closeTo(0.02, 12),
      expect.closeTo(0.06, 12),
      expect.closeTo(0.1, 12),
    ]);
  });

  it("keeps the period between particles across frames of uneven length", () => {
    const rate = 37;
    const { advance } = createRecorder(rate);
    const steps = [0.013, 0.05, 0.002, 0.031, 0.1, 0.0167, 0.07, 0.009, 0.044, 0.08];
    const absoluteMoments: number[] = [];
    let frameStart = 0;
    for (let repeat = 0; repeat < 5; repeat++) {
      for (const step of steps) {
        for (const moment of momentsOf(advance(step))) {
          expect(moment).toBeGreaterThan(0);
          expect(moment).toBeLessThanOrEqual(step + 1e-12);
          absoluteMoments.push(frameStart + moment);
        }
        frameStart += step;
      }
    }
    expect(absoluteMoments.length).toBe(Math.floor(rate * frameStart + 1e-9));
    absoluteMoments.forEach((moment, index) => {
      expect(moment).toBeCloseTo((index + 1) / rate, 9);
    });
  });

  it("emits nothing in a frame of zero length", () => {
    const { advance } = createRecorder(100);
    expect(advance(0)).toEqual([]);
  });

  it("emits nothing at a rate of zero", () => {
    const { advance } = createRecorder(0);
    for (let frame = 0; frame < 10; frame++) {
      expect(advance(0.1)).toEqual([]);
    }
  });

  it("ends after the duration, counting only the part of the last frame within it", () => {
    const { advance, schedule, calls } = createRecorder(20, { duration: 0.25 });
    advance(0.125);
    expect(schedule.isPlaying).toBe(true);
    advance(0.125);
    expect(schedule.isPlaying).toBe(false);
    expect(totalCount(calls)).toBe(5);
    advance(0.125);
    expect(totalCount(calls)).toBe(5);
  });

  it("spreads the particles of the last frame over its part within the duration", () => {
    const { advance } = createRecorder(32, { duration: 0.1875 });
    advance(0.125);
    const last = advance(0.125);
    expect(last[0].count).toBe(2);
    expect(momentsOf(last)).toEqual([0.03125, 0.0625]);
  });

  it("emits nothing once stopped", () => {
    const { advance, schedule } = createRecorder(100);
    advance(0.1);
    schedule.stop();
    expect(schedule.isPlaying).toBe(false);
    expect(advance(0.1)).toEqual([]);
  });

  it("restarts the remainder, the elapsed time and the bursts on a new start", () => {
    const { advance, schedule } = createRecorder(10, { duration: 0.2, burstCount: 2 });
    advance(0.05);
    advance(0.05);
    schedule.start(20, { duration: 0.2, burstCount: 3 });
    const calls = advance(0.05);
    expect(calls).toEqual([
      { count: 3, firstMoment: 0, interval: 0 },
      { count: 1, firstMoment: expect.closeTo(0.05, 12), interval: expect.closeTo(0.05, 12) },
    ]);
    advance(0.2);
    expect(schedule.isPlaying).toBe(false);
  });

  it("fires a single burst at the start when no interval is given", () => {
    const { advance, calls } = createRecorder(0, { burstCount: 5 });
    expect(advance(0.1)).toEqual([{ count: 5, firstMoment: 0, interval: 0 }]);
    for (let frame = 0; frame < 20; frame++) {
      advance(0.1);
    }
    expect(totalCount(calls)).toBe(5);
  });

  it("fires bursts at their moments within the frames", () => {
    const { advance } = createRecorder(0, { burstCount: 3, burstInterval: 0.5 });
    expect(advance(0.25)).toEqual([{ count: 3, firstMoment: 0, interval: 0 }]);
    expect(advance(0.25)).toEqual([{ count: 3, firstMoment: 0.25, interval: 0 }]);
    expect(advance(0.25)).toEqual([]);
    expect(advance(0.375)).toEqual([{ count: 3, firstMoment: 0.25, interval: 0 }]);
  });

  it("fires every burst due within a long frame", () => {
    const { advance } = createRecorder(0, { burstCount: 2, burstInterval: 0.1 });
    const calls = advance(0.35);
    expect(calls.map((call) => call.count)).toEqual([2, 2, 2, 2]);
    expect(calls.map((call) => call.firstMoment)).toEqual([
      0,
      expect.closeTo(0.1, 12),
      expect.closeTo(0.2, 12),
      expect.closeTo(0.3, 12),
    ]);
  });

  it("stops the bursts with the duration", () => {
    const { advance, calls } = createRecorder(0, {
      burstCount: 1,
      burstInterval: 0.5,
      duration: 1.2,
    });
    for (let frame = 0; frame < 20; frame++) {
      advance(0.25);
    }
    expect(calls.map((call) => call.firstMoment)).toEqual([0, 0.25, 0.25]);
  });

  it("fires the start burst of a zero duration emission and ends it", () => {
    const { advance, schedule } = createRecorder(100, { duration: 0, burstCount: 4 });
    expect(advance(0.1)).toEqual([{ count: 4, firstMoment: 0, interval: 0 }]);
    expect(schedule.isPlaying).toBe(false);
  });

  it("emits particles for the distance moved, spread over the frame", () => {
    const { advance } = createRecorder(0, { ratePerDistance: 2 });
    const [call] = advance(0.1, 5);
    expect(call.count).toBe(10);
    expect(call.interval).toBeCloseTo(0.01, 12);
    expect(call.firstMoment).toBeCloseTo(0.01, 12);
  });

  it("adds the particles by distance to those by time", () => {
    const { advance } = createRecorder(10, { ratePerDistance: 1 });
    expect(totalCount(advance(0.5, 3))).toBe(8);
  });

  it("counts only the distance of the part of the last frame within the duration", () => {
    const { advance } = createRecorder(0, { ratePerDistance: 1, duration: 0.0625 });
    expect(totalCount(advance(0.125, 8))).toBe(4);
  });

  it("rejects invalid rates and options", () => {
    const schedule = new UIEmissionSchedule();
    expect(() => schedule.start(-1, {})).toThrow();
    expect(() => schedule.start(Number.NaN, {})).toThrow();
    expect(() => schedule.start(Infinity, {})).toThrow();
    expect(() => schedule.start(1, { duration: -1 })).toThrow();
    expect(() => schedule.start(1, { ratePerDistance: -0.5 })).toThrow();
    expect(() => schedule.start(1, { burstInterval: 0 })).toThrow();
    expect(() => schedule.start(1, { burstCount: 1.5 })).toThrow();
    expect(() => schedule.start(1, { burstCount: -1 })).toThrow();
  });
});

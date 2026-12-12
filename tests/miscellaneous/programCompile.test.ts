import type { Material, WebGLRenderer } from "three";
import { MeshBasicMaterial } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { whenProgramsReady } from "../../src/core/miscellaneous/programCompile.js";

interface TestProgram {
  ready: boolean;
  reads: number;
  isReady(): boolean;
  getUniforms(): unknown;
}

function createProgram(): TestProgram {
  return {
    ready: false,
    reads: 0,
    isReady(): boolean {
      return this.ready;
    },
    getUniforms(): unknown {
      this.reads++;
      return {};
    },
  };
}

/** A renderer whose programs are those of `programs`; a material left out counts as disposed */
function createRenderer(parallelCompile: boolean): {
  renderer: WebGLRenderer;
  programs: Map<Material, TestProgram>;
  context: { lost: boolean };
} {
  const programs = new Map<Material, TestProgram>();
  const context = {
    lost: false,
    isContextLost(): boolean {
      return this.lost;
    },
  };
  const renderer = {
    getContext: () => context,
    extensions: {
      has: (name: string) => parallelCompile && name === "KHR_parallel_shader_compile",
    },
    properties: {
      get: (material: Material) => ({ currentProgram: programs.get(material) }),
    },
  } as unknown as WebGLRenderer;
  return { renderer, programs, context };
}

function track(promise: Promise<void>): { done: boolean } {
  const state = { done: false };
  void promise.then(() => {
    state.done = true;
  });
  return state;
}

describe("whenProgramsReady", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("waits for builds with KHR_parallel_shader_compile and not for a disposed material", async () => {
    const { renderer, programs } = createRenderer(true);
    const kept = new MeshBasicMaterial();
    const disposed = new MeshBasicMaterial();
    const keptProgram = createProgram();
    programs.set(kept, keptProgram);
    programs.set(disposed, createProgram());

    const state = track(whenProgramsReady(renderer, [kept, disposed]));
    await vi.advanceTimersByTimeAsync(50);
    expect(state.done).toBe(false);

    programs.delete(disposed);
    keptProgram.ready = true;
    await vi.advanceTimersByTimeAsync(10);
    expect(state.done).toBe(true);
    expect(keptProgram.reads).toBe(0);
  });

  it("reads each program in a timer callback of its own without the extension", async () => {
    const { renderer, programs } = createRenderer(false);
    const first = createProgram();
    const second = createProgram();
    const materials = [new MeshBasicMaterial(), new MeshBasicMaterial(), new MeshBasicMaterial()];
    programs.set(materials[0], first);
    programs.set(materials[1], first);
    programs.set(materials[2], second);

    const state = track(whenProgramsReady(renderer, materials));
    await vi.runOnlyPendingTimersAsync();
    expect([first.reads, second.reads]).toEqual([1, 0]);
    expect(state.done).toBe(false);

    await vi.runOnlyPendingTimersAsync();
    expect([first.reads, second.reads]).toEqual([1, 1]);
    expect(state.done).toBe(true);
  });

  it("ends when the context is lost", async () => {
    const { renderer, programs, context } = createRenderer(true);
    const material = new MeshBasicMaterial();
    programs.set(material, createProgram());

    const state = track(whenProgramsReady(renderer, [material]));
    await vi.advanceTimersByTimeAsync(30);
    expect(state.done).toBe(false);

    context.lost = true;
    await vi.advanceTimersByTimeAsync(10);
    expect(state.done).toBe(true);
  });
});

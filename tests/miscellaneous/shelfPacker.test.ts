import { describe, expect, it } from "vitest";

import type { UIPackedRect } from "../../src/core/miscellaneous/canvas-atlas/UIShelfPacker.js";
import { UIShelfPacker } from "../../src/core/miscellaneous/canvas-atlas/UIShelfPacker.js";

const SIDE = 256;

function overlap(a: UIPackedRect, b: UIPackedRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Repeatable numbers from 0 to 1 */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

describe("UIShelfPacker", () => {
  it("takes a rectangle as large as the area and nothing more", () => {
    const packer = new UIShelfPacker(SIDE, SIDE);
    expect(packer.insert(SIDE, SIDE)).toEqual({ x: 0, y: 0, width: SIDE, height: SIDE });
    expect(packer.insert(1, 1)).toBeNull();
  });

  it("refuses a rectangle larger than the area", () => {
    const packer = new UIShelfPacker(SIDE, SIDE);
    expect(packer.insert(SIDE + 1, 1)).toBeNull();
    expect(packer.insert(1, SIDE + 1)).toBeNull();
    expect(packer.empty).toBe(true);
  });

  it("keeps rectangles apart and inside the area while they come and go", () => {
    const random = createRandom(7);
    const packer = new UIShelfPacker(SIDE, SIDE);
    const rects: UIPackedRect[] = [];
    for (let step = 0; step < 2000; step++) {
      if (rects.length > 0 && random() < 0.45) {
        const [removed] = rects.splice(Math.floor(random() * rects.length), 1);
        packer.remove(removed);
        continue;
      }
      const rect = packer.insert(1 + Math.floor(random() * 70), 1 + Math.floor(random() * 40));
      if (rect !== null) {
        expect(rect.x + rect.width).toBeLessThanOrEqual(SIDE);
        expect(rect.y + rect.height).toBeLessThanOrEqual(SIDE);
        expect(rects.some((other) => overlap(rect, other))).toBe(false);
        rects.push(rect);
      }
    }
    for (const rect of rects) {
      packer.remove(rect);
    }
    expect(packer.empty).toBe(true);
    expect(packer.insert(SIDE, SIDE)).not.toBeNull();
  });
});

import { describe, expect, it } from "vitest";

import { UISimplex } from "../../src/core/wrappers/UISolverWrapper/UISimplex.js";

interface Row {
  readonly terms: [number, number][];
  deviation: number;
  upper: number;
  lower: number;
}

function createRandom(seed: number): () => number {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

function evaluate({ terms, deviation }: Row, values: readonly number[]): number {
  return terms.reduce(
    (sum, [unknown, coefficient]) => sum + coefficient * values[unknown],
    deviation,
  );
}

/** Price of a point, infinite when it breaks a required row */
function computeCost(
  weights: readonly number[],
  rows: readonly Row[],
  values: readonly number[],
): number {
  let cost = values.reduce((sum, value, i) => sum + weights[i] * Math.abs(value), 0);
  for (const row of rows) {
    const deviation = evaluate(row, values);
    if (Math.abs(deviation) > 1e-6) {
      cost += Math.abs(deviation) * (deviation > 0 ? row.upper : row.lower);
    }
  }
  return cost;
}

describe("UISimplex", () => {
  it("leaves the unknowns at zero when nothing pulls them", () => {
    const simplex = new UISimplex([1, 1]);
    simplex.addRow(
      [
        [0, 1],
        [1, 1],
      ],
      -5,
      Infinity,
      0,
    );
    expect(simplex.solve()).toBe(true);
    expect([simplex.getDeviation(0), simplex.getDeviation(1)]).toEqual([0, 0]);
  });

  it("moves the cheaper unknown", () => {
    const simplex = new UISimplex([10, 1]);
    simplex.addRow(
      [
        [0, 1],
        [1, -1],
      ],
      4,
      Infinity,
      Infinity,
    );
    expect(simplex.solve()).toBe(true);
    expect([simplex.getDeviation(0), simplex.getDeviation(1)]).toEqual([0, 4]);
  });

  it("reports a conflict and goes on without the released row", () => {
    const simplex = new UISimplex([0]);
    simplex.addRow([[0, 1]], -3, Infinity, Infinity);
    expect(simplex.solve()).toBe(true);
    simplex.addRow([[0, 1]], -5, Infinity, Infinity);
    expect(simplex.solve()).toBe(false);
    simplex.setWeights(2, 0, 0);
    expect(simplex.solve()).toBe(true);
    expect(simplex.getDeviation(0)).toBeCloseTo(3);
  });

  /* The cost is convex, so a point no single step improves along any pair of unknowns is close to
     the best one, and a random search around it finds nothing cheaper */
  it("finds a point no nearby one is cheaper than, after every shift", () => {
    const random = createRandom(17);
    const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
    for (let run = 0; run < 400; run++) {
      const weights = Array.from({ length: 2 + Math.floor(random() * 5) }, () => pick([1, 1, 10]));
      const simplex = new UISimplex(weights);
      const rows: Row[] = [];
      for (let i = 0; i < 1 + Math.floor(random() * 8); i++) {
        const weight = pick([Infinity, 100, 1e4, 1]);
        const relation = pick([0, 1, 2]);
        const terms = weights
          .map((_, unknown): [number, number] => [unknown, pick([0, 0, 1, -1, 0.5, 2])])
          .filter(([, coefficient]) => coefficient !== 0);
        const row = {
          terms,
          deviation: Math.round(random() * 100 - 50),
          upper: relation === 2 ? 0 : weight,
          lower: relation === 1 ? 0 : weight,
        };
        rows.push(row);
        simplex.addRow(row.terms, row.deviation, row.upper, row.lower);
      }
      for (let change = 0; change < 5 && simplex.solve(); change++) {
        const values = weights.map((_, i) => simplex.getDeviation(i));
        const cost = computeCost(weights, rows, values);
        expect(cost).toBeLessThan(Infinity);
        rows.forEach((row, i) => {
          expect(simplex.getDeviation(weights.length + i)).toBeCloseTo(evaluate(row, values), 6);
        });
        for (let attempt = 0; attempt < 60; attempt++) {
          const size = 10 ** (random() * 4 - 2);
          const nearby = values.map((value) => value + pick([0, 0, 1, -1, 0.5, 2, -2]) * size);
          expect(computeCost(weights, rows, nearby)).toBeGreaterThan(cost * (1 - 1e-9) - 1e-4);
        }
        const changed = Math.floor(random() * rows.length);
        const amount = Math.round(random() * 60 - 30);
        rows[changed].deviation += amount;
        simplex.shift(weights.length + changed, amount);
        if (change % 2 === 0) {
          simplex.solve();
        }
        const reweighed = Math.floor(random() * rows.length);
        rows[reweighed].upper = pick([0, 0, 1, 100, Infinity]);
        rows[reweighed].lower = pick([0, 0, 1, 100, Infinity]);
        simplex.setWeights(
          weights.length + reweighed,
          rows[reweighed].upper,
          rows[reweighed].lower,
        );
      }
    }
  });
});

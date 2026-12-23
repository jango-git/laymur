import { describe, expect, it, vi } from "vitest";

import {
  UIAnchor,
  UIAspectConstraint,
  UIExpression,
  UIHorizontalDistanceConstraint,
  UIHorizontalProportionConstraint,
  UIOrientation,
  UIPriority,
  UIRelation,
  UIVerticalDistanceConstraint,
  UIWidthConstraint,
} from "../../src/core/index.js";
import { isUIPlaneElement, isUIPointElement } from "../../src/core/miscellaneous/shared.js";
import type {
  ConstraintDescription,
  UIConstraintConflict,
  UISolverVariable,
} from "../../src/core/wrappers/UISolverWrapper/UISolverWrapper.Internal.js";
import { UISolverWrapper } from "../../src/core/wrappers/UISolverWrapper/UISolverWrapper.js";
import { createBox, createLayer } from "../helpers/elements.js";

type Terms = [UISolverVariable, number][];

/** Names of the rejected constraints are the strings given as owners */
function createSolver(): {
  solver: UISolverWrapper;
  rejected: unknown[];
  constrain: (
    terms: Terms,
    value: number,
    options?: { relation?: UIRelation; priority?: UIPriority; owner?: string },
  ) => ConstraintDescription;
} {
  const rejected: unknown[] = [];
  const solver = new UISolverWrapper((conflicts) =>
    rejected.push(...conflicts.map(({ constraint }) => constraint)),
  );
  return {
    solver,
    rejected,
    constrain: (terms, value, options = {}) =>
      solver.createConstraint(
        new UIExpression(-value, terms),
        options.relation ?? UIRelation.EQUAL,
        options.priority ?? UIPriority.P0,
        true,
        options.owner as never,
      ),
  };
}

describe("chains of required constraints", () => {
  it("solve whatever the order they are created in", () => {
    const layer = createLayer({ width: 400, height: 200 });
    const first = createBox(layer);
    const second = createBox(layer);
    new UIHorizontalDistanceConstraint(first, second, { anchorA: 1, anchorB: 0, distance: 5 });
    new UIHorizontalProportionConstraint(first, second, { proportion: 0.5 });
    new UIHorizontalDistanceConstraint(layer, first, { anchorA: 0, anchorB: 0, distance: 20 });
    new UIAspectConstraint(second, { aspect: 2 });
    const width = new UIWidthConstraint(first, { width: 100 });
    layer.update(0);
    expect([first.x, first.width, second.x, second.width, second.height]).toEqual([
      20, 100, 125, 50, 25,
    ]);
    width.width = 200;
    layer.update(0);
    expect([second.x, second.width, second.height]).toEqual([225, 100, 50]);
    layer.destroy();
  });

  it("follow the size of the layer", () => {
    const layer = createLayer({ width: 400, height: 200 });
    const box = createBox(layer);
    new UIHorizontalProportionConstraint(layer, box, { proportion: 0.5 });
    new UIHorizontalDistanceConstraint(layer, box, { anchorA: 1, anchorB: 1, distance: -10 });
    layer.update(0);
    layer.resize(1000, 200);
    layer.update(0);
    expect([box.x, box.width]).toEqual([490, 500]);
    layer.destroy();
  });

  it("give a variable its own value back once they no longer determine it", () => {
    const { solver, constrain } = createSolver();
    const x = solver.createVariable(10, UIPriority.P7);
    const constraint = constrain([[x, 1]], 50);
    expect(solver.readVariableValue(x)).toBe(50);
    solver.suggestVariableValue(x, 30);
    expect(solver.readVariableValue(x)).toBe(50);
    solver.setConstraintEnabled(constraint, false);
    expect(solver.readVariableValue(x)).toBe(30);
    solver.setConstraintEnabled(constraint, true);
    expect(solver.readVariableValue(x)).toBe(50);
    solver.removeConstraint(constraint);
    expect(solver.readVariableValue(x)).toBe(30);
  });

  it("switch with the orientation of the layer", () => {
    const layer = createLayer({ width: 400, height: 200 });
    const box = createBox(layer, { x: 7 });
    new UIHorizontalDistanceConstraint(layer, box, {
      anchorA: 0,
      anchorB: 0,
      distance: 50,
      orientation: UIOrientation.HORIZONTAL,
    });
    layer.update(0);
    expect(box.x).toBe(50);
    layer.resize(200, 400);
    layer.update(0);
    expect(box.x).toBe(7);
    layer.destroy();
  });

  it("take a variable dropped from a constraint out of it", () => {
    const { solver, constrain } = createSolver();
    const a = solver.createVariable(1, UIPriority.P7);
    const b = solver.createVariable(2, UIPriority.P7);
    const constraint = constrain([[a, 1]], 40);
    expect(solver.readVariableValue(a)).toBe(40);
    solver.setConstraintExpression(constraint, new UIExpression(-40, [[b, 1]]));
    expect(solver.readVariableValue(a)).toBe(1);
    expect(solver.readVariableValue(b)).toBe(40);
    solver.removeVariable(a);
    expect(() => solver.removeVariable(b)).toThrow(/a constraint uses the variable/);
  });
});

describe("constraints that leave a choice", () => {
  it("solve required equations that only together give the values", () => {
    const { solver, constrain } = createSolver();
    const a = solver.createVariable(0, UIPriority.P7);
    const b = solver.createVariable(0, UIPriority.P7);
    constrain(
      [
        [a, 1],
        [b, 1],
      ],
      100,
    );
    const difference = constrain(
      [
        [a, 1],
        [b, -1],
      ],
      20,
    );
    expect(solver.readVariableValue(a)).toBeCloseTo(60);
    expect(solver.readVariableValue(b)).toBeCloseTo(40);
    solver.setConstraintExpression(
      difference,
      new UIExpression(-40, [
        [a, 1],
        [b, -1],
      ]),
    );
    expect(solver.readVariableValue(a)).toBeCloseTo(70);
    expect(solver.readVariableValue(b)).toBeCloseTo(30);
  });

  it("follow the variables that chains determine", () => {
    const { solver, constrain } = createSolver();
    const limit = solver.createVariable(0, UIPriority.P7);
    const width = solver.createVariable(80, UIPriority.P6);
    const limitConstraint = constrain([[limit, 1]], 50);
    constrain(
      [
        [width, 1],
        [limit, -1],
      ],
      0,
      { relation: UIRelation.LESS_THAN },
    );
    expect(solver.readVariableValue(width)).toBeCloseTo(50);
    solver.setConstraintExpression(limitConstraint, new UIExpression(-70, [[limit, 1]]));
    expect(solver.readVariableValue(width)).toBeCloseTo(70);
    solver.setConstraintExpression(limitConstraint, new UIExpression(-300, [[limit, 1]]));
    expect(solver.readVariableValue(width)).toBeCloseTo(80);
    solver.suggestVariableValue(width, 90);
    expect(solver.readVariableValue(width)).toBeCloseTo(90);
  });

  it("keep the solved value when a suggested one returns before a read", () => {
    const { solver, constrain } = createSolver();
    const width = solver.createVariable(80, UIPriority.P6);
    constrain([[width, 1]], 50, { relation: UIRelation.LESS_THAN });
    expect(solver.readVariableValue(width)).toBeCloseTo(50);
    solver.suggestVariableValue(width, 20);
    solver.suggestVariableValue(width, 80);
    expect(solver.readVariableValue(width)).toBeCloseTo(50);
  });

  it("hold the required constraints after a long series of changes", () => {
    const { solver, constrain } = createSolver();
    const x = solver.createVariable(5, UIPriority.P7);
    const width = solver.createVariable(60, UIPriority.P6);
    const minimum = constrain([[width, 1]], 10, { relation: UIRelation.GREATER_THAN });
    const edge = constrain(
      [
        [x, 1],
        [width, 1],
      ],
      100,
    );
    for (let i = 0; i < 500; i++) {
      const minimumWidth = (i * 37) % 150;
      const edgeValue = 100 + ((i * 53) % 90);
      solver.setConstraintExpression(minimum, new UIExpression(-minimumWidth, [[width, 1]]));
      solver.setConstraintExpression(
        edge,
        new UIExpression(-edgeValue, [
          [x, 1],
          [width, 1],
        ]),
      );
      const solvedWidth = solver.readVariableValue(width);
      expect(solvedWidth).toBeCloseTo(Math.max(60, minimumWidth));
      expect(solver.readVariableValue(x) + solvedWidth).toBeCloseTo(edgeValue);
    }
  });
});

describe("conflicts of required constraints", () => {
  it("reject only the constraints that conflict with earlier ones", () => {
    const { solver, rejected, constrain } = createSolver();
    const height = solver.createVariable(20, UIPriority.P6);
    constrain([[height, 1]], 218, { relation: UIRelation.LESS_THAN, owner: "maximum" });
    constrain([[height, 1]], 300, { relation: UIRelation.GREATER_THAN, owner: "minimum" });
    const exact = constrain([[height, 1]], 148, { owner: "exact" });
    expect(solver.readVariableValue(height)).toBe(148);
    expect(solver.isConstraintApplied(exact)).toBe(true);
    expect(rejected).toEqual(["minimum"]);
  });

  it("appear and go with a number, each reported once", () => {
    const { solver, rejected, constrain } = createSolver();
    const width = solver.createVariable(10, UIPriority.P6);
    const exact = constrain([[width, 1]], 40);
    const maximum = constrain([[width, 1]], 50, {
      relation: UIRelation.LESS_THAN,
      owner: "maximum",
    });
    expect(solver.isConstraintApplied(maximum)).toBe(true);
    solver.setConstraintExpression(exact, new UIExpression(-60, [[width, 1]]));
    expect(solver.readVariableValue(width)).toBe(60);
    solver.setConstraintExpression(exact, new UIExpression(-70, [[width, 1]]));
    expect(solver.isConstraintApplied(maximum)).toBe(false);
    solver.setConstraintExpression(exact, new UIExpression(-30, [[width, 1]]));
    expect(solver.isConstraintApplied(maximum)).toBe(true);
    expect(rejected).toEqual(["maximum"]);
  });

  it("leave nothing behind once they are gone", () => {
    const { solver, constrain } = createSolver();
    const x = solver.createVariable(10, UIPriority.P7);
    /* A change of one constraint out of many is applied without planning the layout from scratch */
    for (let i = 0; i < 20; i++) {
      constrain([[solver.createVariable(0, UIPriority.P7), 1]], i);
    }
    const maximum = constrain([[x, 1]], 21, { relation: UIRelation.LESS_THAN });
    constrain([[x, 1]], 81);
    for (let i = 0; i < 3; i++) {
      solver.setConstraintEnabled(maximum, true);
      expect(solver.readVariableValue(x)).toBeCloseTo(10);
      solver.setConstraintEnabled(maximum, false);
      expect(solver.readVariableValue(x)).toBeCloseTo(81);
    }
  });

  it("appear and go with the size of the layer", () => {
    const { solver, rejected, constrain } = createSolver();
    const layerWidth = solver.createVariable(400, UIPriority.P0);
    const width = solver.createVariable(10, UIPriority.P6);
    constrain([[width, 1]], 300);
    const inside = constrain(
      [
        [width, 1],
        [layerWidth, -1],
      ],
      0,
      { relation: UIRelation.LESS_THAN, owner: "inside" },
    );
    expect(solver.isConstraintApplied(inside)).toBe(true);
    solver.suggestVariableValue(layerWidth, 200);
    expect(solver.isConstraintApplied(inside)).toBe(false);
    solver.suggestVariableValue(layerWidth, 500);
    expect(solver.isConstraintApplied(inside)).toBe(true);
    expect(rejected).toEqual(["inside"]);
  });

  it("name the earlier constraints they come from, through a chain too", () => {
    const conflicts: UIConstraintConflict[] = [];
    const solver = new UISolverWrapper((found) => conflicts.push(...found));
    const layerWidth = solver.createVariable(1000, UIPriority.P0);
    const [card, icon, other] = [1, 2, 3].map((x) => solver.createVariable(x, UIPriority.P7));
    const constrain = (terms: Terms, value: number, relation: UIRelation, owner: string): void => {
      solver.createConstraint(
        new UIExpression(-value, terms),
        relation,
        UIPriority.P0,
        true,
        owner as never,
      );
    };
    constrain(
      [
        [card, 1],
        [layerWidth, -0.5],
      ],
      0,
      UIRelation.EQUAL,
      "card is half of the layer",
    );
    constrain([[other, 1]], 5, UIRelation.EQUAL, "other");
    constrain(
      [
        [icon, 1],
        [card, -1],
      ],
      0,
      UIRelation.EQUAL,
      "icon is the card",
    );
    constrain([[icon, 1]], 300, UIRelation.LESS_THAN, "icon is at most 300");
    expect(solver.readVariableValue(icon)).toBe(500);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].constraint).toBe("icon is at most 300");
    expect([...conflicts[0].opponents].sort()).toEqual([
      "card is half of the layer",
      "icon is the card",
    ]);
  });
});

describe("several changes before a read", () => {
  /** Unrelated constraints, so that a few changes do not have the whole layout planned anew */
  function addOthers({ solver, constrain }: ReturnType<typeof createSolver>): void {
    for (let i = 0; i < 60; i++) {
      constrain([[solver.createVariable(0, UIPriority.P7), 1]], i);
    }
  }

  it("give a new constraint the size changed along with it", () => {
    const context = createSolver();
    const { solver, constrain } = context;
    addOthers(context);
    const card = solver.createVariable(1, UIPriority.P7);
    const button = solver.createVariable(10, UIPriority.P6);
    const width = constrain([[card, 1]], 100);
    constrain([[button, 1]], 20, { relation: UIRelation.GREATER_THAN });
    constrain([[button, 1]], 30, { priority: UIPriority.P3 });
    expect(solver.readVariableValue(button)).toBeCloseTo(30);
    solver.setConstraintExpression(width, new UIExpression(-300, [[card, 1]]));
    constrain(
      [
        [button, 1],
        [card, -0.5],
      ],
      0,
      { priority: UIPriority.P2 },
    );
    expect(solver.readVariableValue(button)).toBeCloseTo(150);
  });

  it.each([true, false])("keep a removed constraint out, enabled before: %s", (enabled) => {
    for (let count = 1; count < 14; count++) {
      const context = createSolver();
      const { solver, constrain } = context;
      addOthers(context);
      const chain = Array.from({ length: count }, (_, i) =>
        solver.createVariable(i, UIPriority.P7),
      );
      const [a, b, known] = [1, 2, 3].map((x) => solver.createVariable(x, UIPriority.P7));
      const step = constrain([[known, 1]], 50);
      const equal: Terms = [
        [a, 1],
        [b, -1],
      ];
      const link = constrain(equal, 0, { priority: UIPriority.P2 });
      constrain([[a, 1]], 10, { relation: UIRelation.GREATER_THAN });
      constrain([[b, 1]], 5, { relation: UIRelation.GREATER_THAN });
      const removed = constrain(
        [
          [a, 1],
          [known, 1],
        ],
        70,
        { priority: UIPriority.P3 },
      );
      solver.readVariableValue(a);
      solver.setConstraintEnabled(removed, enabled);
      solver.readVariableValue(a);
      solver.removeConstraint(removed);
      solver.removeConstraint(step);
      [...chain, known].reduce((previous, next) => {
        constrain(
          [
            [previous, 1],
            [next, -1],
          ],
          0,
          { priority: UIPriority.P2 },
        );
        return next;
      });
      solver.readVariableValue(known);
      solver.setConstraintExpression(
        link,
        new UIExpression(0, [
          [a, 1],
          [b, -2],
        ]),
      );
      expect(solver.readVariableValue(a)).toBeCloseTo(2 * solver.readVariableValue(b));
    }
  });
});

describe("a layout that keeps changing", () => {
  interface Rule {
    /** Pairs of a variable key and its coefficient */
    terms: [number, number][];
    value: number;
    relation: UIRelation;
    priority: UIPriority;
    enabled: boolean;
  }

  interface Variable {
    handle: UISolverVariable;
    value: number;
    priority: UIPriority;
  }

  const WEIGHTS = [0, 1e8, 1e7, 1e5, 1e4, 100, 10, 1];
  const VARIABLE_PRIORITIES = [UIPriority.P7, UIPriority.P7, UIPriority.P6, UIPriority.P0];

  function createRandom(seed: number): () => number {
    let state = seed;
    return () => (state = (state * 48271) % 2147483647) / 2147483647;
  }

  /** Weighted sum of deviations, infinite when an applied required constraint does not hold */
  function computeCost(
    solver: UISolverWrapper,
    wanted: ReadonlyMap<number, Variable>,
    rules: ReadonlyMap<Rule, ConstraintDescription>,
  ): number {
    const read = (key: number): number => solver.readVariableValue(wanted.get(key)!.handle);
    let cost = 0;
    for (const [key, { value, priority }] of wanted) {
      if (priority === UIPriority.P0) {
        expect(read(key)).toBe(value);
      }
      cost += Math.abs(read(key) - value) * WEIGHTS[priority];
    }
    for (const [rule, handle] of rules) {
      if (!solver.isConstraintApplied(handle)) {
        continue;
      }
      const sum = rule.terms.reduce((total, [key, k]) => total + k * read(key), -rule.value);
      const violation =
        rule.relation === UIRelation.EQUAL
          ? Math.abs(sum)
          : Math.max(0, rule.relation === UIRelation.LESS_THAN ? sum : -sum);
      if (rule.priority !== UIPriority.P0) {
        cost += violation * WEIGHTS[rule.priority];
      } else if (violation > 1e-5) {
        return Infinity;
      }
    }
    return cost;
  }

  it("is solved as well as the same layout built at once", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const random = createRandom(seed);
      const integer = (from: number, to: number): number =>
        from + Math.floor(random() * (to - from + 1));
      const pick = <T>(items: readonly T[]): T => items[integer(0, items.length - 1)];
      const { solver } = createSolver();
      const variables = new Map<number, Variable>();
      const rules = new Map<Rule, ConstraintDescription>();
      const pickRule = (): [Rule, ConstraintDescription] => pick([...rules]);
      let nextKey = 0;

      const addVariable = (): void => {
        const value = integer(0, 200);
        const priority = pick(VARIABLE_PRIORITIES);
        variables.set(nextKey++, {
          handle: solver.createVariable(value, priority),
          value,
          priority,
        });
      };
      const toExpression = (rule: Rule, map: ReadonlyMap<number, Variable>): UIExpression =>
        new UIExpression(
          -rule.value,
          rule.terms.map(([key, k]): [UISolverVariable, number] => [map.get(key)!.handle, k]),
        );
      const createTerms = (): Rule["terms"] => {
        const terms = new Map<number, number>();
        for (let i = integer(1, 3); i > 0; i--) {
          terms.set(pick([...variables.keys()]), pick([1, -1, 0.5, 2, 0]));
        }
        return [...terms];
      };
      const createIn = (
        target: UISolverWrapper,
        rule: Rule,
        map: ReadonlyMap<number, Variable>,
      ): ConstraintDescription =>
        target.createConstraint(
          toExpression(rule, map),
          rule.relation,
          rule.priority,
          rule.enabled,
          {} as never,
        );
      const addRule = (): void => {
        const rule: Rule = {
          terms: createTerms(),
          value: integer(-50, 200),
          relation: pick([UIRelation.EQUAL, UIRelation.EQUAL, UIRelation.LESS_THAN]),
          priority: pick([UIPriority.P0, UIPriority.P0, UIPriority.P2, UIPriority.P4]),
          enabled: random() < 0.9,
        };
        rules.set(rule, createIn(solver, rule, variables));
      };
      const removeRule = ([rule, handle]: [Rule, ConstraintDescription]): void => {
        solver.removeConstraint(handle);
        rules.delete(rule);
      };

      const changes: (() => void)[] = [
        addRule,
        () => {
          removeRule(pickRule());
        },
        () => {
          const [rule, handle] = pickRule();
          rule.enabled = !rule.enabled;
          solver.setConstraintEnabled(handle, rule.enabled);
        },
        () => {
          const [rule, handle] = pickRule();
          rule.value = integer(-50, 200);
          solver.setConstraintExpression(handle, toExpression(rule, variables));
        },
        () => {
          const [rule, handle] = pickRule();
          rule.terms = createTerms();
          solver.setConstraintExpression(handle, toExpression(rule, variables));
        },
        () => {
          const [rule, handle] = pickRule();
          rule.priority = pick([UIPriority.P0, UIPriority.P1, UIPriority.P5]);
          solver.setConstraintPriority(handle, rule.priority);
        },
        () => {
          const [rule, handle] = pickRule();
          rule.relation = pick([UIRelation.EQUAL, UIRelation.LESS_THAN, UIRelation.GREATER_THAN]);
          solver.setConstraintRelation(handle, rule.relation);
        },
        () => {
          const variable = pick([...variables.values()]);
          variable.value = integer(0, 200);
          solver.suggestVariableValue(variable.handle, variable.value);
        },
        () => {
          const [key, { handle }] = pick([...variables]);
          [...rules]
            .filter(([{ terms }]) => terms.some(([used]) => used === key))
            .forEach(removeRule);
          solver.removeVariable(handle);
          variables.delete(key);
          addVariable();
          addRule();
        },
      ];

      for (let i = 0; i < 16; i++) {
        addVariable();
      }
      for (let i = 0; i < 24; i++) {
        addRule();
      }
      for (let step = 0; step < 60; step++) {
        for (let i = integer(1, 5); i > 0; i--) {
          if (rules.size === 0) {
            addRule();
          }
          pick(changes)();
        }
        const { solver: fresh } = createSolver();
        const freshVariables = new Map(
          [...variables].map(([key, { value, priority }]) => [
            key,
            { handle: fresh.createVariable(value, priority), value, priority },
          ]),
        );
        const freshRules = new Map(
          [...rules.keys()].map((rule) => [rule, createIn(fresh, rule, freshVariables)]),
        );
        expect([...rules.values()].map((handle) => solver.isConstraintApplied(handle))).toEqual(
          [...freshRules.values()].map((handle) => fresh.isConstraintApplied(handle)),
        );
        const expected = computeCost(fresh, freshVariables, freshRules);
        const cost = computeCost(solver, variables, rules);
        expect(expected).toBeLessThan(Infinity);
        expect(Math.abs(cost - expected)).toBeLessThan(1e-6 * Math.max(1, expected));
      }
    }
  });
});

describe("constraints of a variable", () => {
  it("are found by any of the variables, zero coefficients and disabled ones included", () => {
    const { solver, constrain } = createSolver();
    const [a, b, c] = [1, 2, 3].map((value) => solver.createVariable(value, UIPriority.P7));
    constrain(
      [
        [a, 1],
        [b, 0],
      ],
      10,
      { owner: "both" },
    );
    const single = constrain([[b, 1]], 20, { owner: "single" });
    solver.setConstraintEnabled(single, false);
    expect([...solver.findOwners([a, b])]).toEqual(["both", "single"]);
    expect([...solver.findOwners([a])]).toEqual(["both"]);
    expect([...solver.findOwners([c])]).toEqual([]);
    solver.setConstraintExpression(single, new UIExpression(-20, [[c, 1]]));
    expect([...solver.findOwners([b])]).toEqual(["both"]);
    expect([...solver.findOwners([c])]).toEqual(["single"]);
  });
});

describe("solver version", () => {
  it("stays when a change cannot move anything", () => {
    const { solver, constrain } = createSolver();
    const x = solver.createVariable(10, UIPriority.P7);
    constrain([[x, 1]], 50);
    solver.readVariableValue(x);
    const { version } = solver;
    solver.suggestVariableValue(x, 30);
    expect(solver.version).toBe(version);
  });

  it("changes with a value that no constraint determines", () => {
    const { solver } = createSolver();
    const x = solver.createVariable(10, UIPriority.P7);
    const { version } = solver;
    solver.suggestVariableValue(x, 30);
    expect(solver.version).not.toBe(version);
    expect(solver.readVariableValue(x)).toBe(30);
  });
});

describe("isUIPointElement and isUIPlaneElement", () => {
  it("tell elements apart without solving the layout", () => {
    const layer = createLayer();
    const box = createBox(layer);
    const anchor = new UIAnchor(layer);
    new UIVerticalDistanceConstraint(layer, box);
    const read = vi.spyOn(UISolverWrapper.prototype, "readVariableValue");
    expect(isUIPlaneElement(box)).toBe(true);
    expect(isUIPlaneElement(layer)).toBe(true);
    expect(isUIPlaneElement(anchor)).toBe(false);
    expect(isUIPointElement(anchor)).toBe(true);
    expect(isUIPointElement({})).toBe(false);
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
    layer.destroy();
  });
});

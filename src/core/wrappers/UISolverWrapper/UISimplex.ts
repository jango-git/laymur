import { SOLVER_EPSILON } from "./UISolverWrapper.Internal.js";

/** Largest coefficient taken for a rounding error of zero */
const COEFFICIENT_EPSILON = 1e-12;

/**
 * Finds the point with the smallest weighted sum of deviations from zero by the dual simplex method.
 *
 * An entity is an unknown or a row, a linear function of the unknowns. A deviation costs its size
 * times the upper weight above zero and the lower weight below it, an infinite weight forbids it.
 *
 * As many entities as there are unknowns stand at zero, the columns of the table, and the others
 * follow from them. The force of an entity is the slope of its cost, anywhere between its weights
 * at zero. The forces are always in balance, and solving moves them until each one matches the side
 * its entity is on.
 * @internal
 */
export class UISimplex {
  /** Entities at zero */
  private readonly columns: number[] = [];
  /** Entities that follow from them, and their deviations */
  private readonly rows: number[] = [];
  private readonly deviations: number[] = [];
  /** Coefficients of the rows by columns */
  private readonly table: Float64Array[] = [];

  /** By entity */
  private readonly upperWeights: number[] = [];
  private readonly lowerWeights: number[] = [];
  private readonly forces: number[] = [];
  /** Column of an entity, or the inverted index of its row */
  private readonly places: number[] = [];
  /** Whether the force of every row matches the side it is on, and no weight is exceeded */
  private solved = false;
  /** Row that no force can bring to zero, as of the last solving that found a conflict */
  private conflictingRow = -1;

  /** @param weights Weights of the unknowns, which are the first entities */
  constructor(weights: readonly number[]) {
    for (const weight of weights) {
      this.places.push(this.columns.length);
      this.columns.push(this.addEntity(weight, weight));
    }
  }

  /**
   * @param terms Pairs of an unknown and its coefficient
   * @param deviation Value of the row when no unknown deviates
   */
  public addRow(
    terms: readonly (readonly [number, number])[],
    deviation: number,
    upperWeight: number,
    lowerWeight: number,
  ): void {
    this.solved = false;
    const cells = new Float64Array(this.columns.length);
    for (const [unknown, coefficient] of terms) {
      const place = this.places[unknown];
      if (place >= 0) {
        cells[place] += coefficient;
      } else {
        deviation += coefficient * this.deviations[~place];
        this.table[~place].forEach((cell, i) => (cells[i] += coefficient * cell));
      }
    }
    this.places.push(~this.rows.length);
    this.rows.push(this.addEntity(upperWeight, lowerWeight));
    this.deviations.push(deviation);
    this.table.push(cells);
  }

  /** Moves the zero of an entity, so that its deviation grows by the given amount */
  public shift(entity: number, amount: number): void {
    this.solved = false;
    const place = this.places[entity];
    if (place < 0) {
      this.deviations[~place] += amount;
      return;
    }
    for (let i = 0; i < this.rows.length; i++) {
      this.deviations[i] -= this.table[i][place] * amount;
    }
  }

  public getDeviation(entity: number): number {
    const place = this.places[entity];
    return place < 0 ? this.deviations[~place] : 0;
  }

  /** Changes the price of a deviation. Zero weights stop a row from having any effect. */
  public setWeights(entity: number, upperWeight: number, lowerWeight: number): void {
    const { forces } = this;
    this.upperWeights[entity] = upperWeight;
    this.lowerWeights[entity] = lowerWeight;
    const force = Math.min(Math.max(forces[entity], -lowerWeight), upperWeight);
    const place = this.places[entity];
    if (force === forces[entity]) {
      this.solved &&= place >= 0;
      return;
    }
    if (place < 0) {
      this.addForce(~place, force - forces[entity]);
    }
    if (!this.solved || !this.descend()) {
      this.solved = false;
      forces.fill(0);
    }
  }

  /**
   * After a solving that found a conflict
   * @returns Entities of infinite weights that conflict, with factors that cancel the unknowns
   */
  public getConflict(): [number, number][] {
    const conflict: [number, number][] = [[this.rows[this.conflictingRow], 1]];
    this.table[this.conflictingRow].forEach((cell, j) => {
      if (Math.abs(cell) > SOLVER_EPSILON) {
        conflict.push([this.columns[j], -cell]);
      }
    });
    return conflict;
  }

  /** @returns False if infinite weights conflict */
  public solve(): boolean {
    const { columns, rows, deviations, table, upperWeights, lowerWeights, forces } = this;
    for (;;) {
      let leaving = -1;
      for (let i = 0; i < rows.length; i++) {
        const entity = rows[i];
        if (
          (deviations[i] > SOLVER_EPSILON && forces[entity] < upperWeights[entity]) ||
          (deviations[i] < -SOLVER_EPSILON && forces[entity] > -lowerWeights[entity])
        ) {
          if (leaving < 0 || entity < rows[leaving]) {
            leaving = i;
          }
        }
      }
      if (leaving < 0) {
        this.solved = true;
        return true;
      }

      const cells = table[leaving];
      const entity = rows[leaving];
      const direction = deviations[leaving] > 0 ? 1 : -1;
      const target = direction > 0 ? upperWeights[entity] : -lowerWeights[entity];
      let step = Math.abs(target - forces[entity]);
      let entering = -1;
      for (let j = 0; j < columns.length; j++) {
        const rate = -direction * cells[j];
        if (Math.abs(rate) > SOLVER_EPSILON) {
          const column = columns[j];
          const bound = rate > 0 ? upperWeights[column] : -lowerWeights[column];
          const room = Math.max(0, (bound - forces[column]) / rate);
          if (room < step || (room === step && entering >= 0 && column < columns[entering])) {
            step = room;
            entering = j;
          }
        }
      }
      if (step === Infinity) {
        this.conflictingRow = leaving;
        return false;
      }

      for (let j = 0; j < columns.length; j++) {
        forces[columns[j]] -= direction * step * cells[j];
      }
      if (entering < 0) {
        forces[entity] = target;
        continue;
      }
      forces[entity] += direction * step;
      const column = columns[entering];
      forces[column] =
        direction * cells[entering] < 0 ? upperWeights[column] : -lowerWeights[column];
      this.pivot(leaving, entering);
    }
  }

  /**
   * From a solved state in which some columns push harder than their weights, moves these off zero
   * until every force is between its weights again
   * @returns False if it takes too long
   */
  private descend(): boolean {
    const { columns, rows, deviations, table, upperWeights, lowerWeights, forces } = this;
    for (let round = 0; round < rows.length + columns.length; round++) {
      let column = -1;
      let excess = 0;
      for (let j = 0; j < columns.length; j++) {
        const entity = columns[j];
        const force = forces[entity];
        const over = Math.max(force - upperWeights[entity], -lowerWeights[entity] - force);
        if (over > Math.abs(force) * SOLVER_EPSILON && over > SOLVER_EPSILON) {
          if (column < 0 || entity < columns[column]) {
            column = j;
            excess = over;
          }
        }
      }
      if (column < 0) {
        return true;
      }

      const entity = columns[column];
      const direction = forces[entity] > upperWeights[entity] ? 1 : -1;
      const stops: { row: number; distance: number; gain: number }[] = [];
      for (let i = 0; i < rows.length; i++) {
        const rate = direction * table[i][column];
        if (Math.abs(rate) <= SOLVER_EPSILON) {
          continue;
        }
        const deviation = Math.abs(deviations[i]) > SOLVER_EPSILON ? deviations[i] : 0;
        if (deviation * rate <= 0) {
          const row = rows[i];
          const room = rate > 0 ? upperWeights[row] - forces[row] : lowerWeights[row] + forces[row];
          if (room > 0) {
            stops.push({ row: i, distance: -deviation / rate, gain: room * Math.abs(rate) });
          }
        }
      }
      stops.sort((a, b) => a.distance - b.distance || rows[a.row] - rows[b.row]);
      let entering = -1;
      for (const { row, gain } of stops) {
        if (gain >= excess) {
          entering = row;
          break;
        }
        excess -= gain;
        this.addForce(
          row,
          (direction * table[row][column] > 0 ? 1 : -1) * (gain / Math.abs(table[row][column])),
        );
      }
      if (entering < 0) {
        return false;
      }
      const bound = direction > 0 ? upperWeights[entity] : -lowerWeights[entity];
      this.addForce(entering, (forces[entity] - bound) / table[entering][column]);
      forces[entity] = bound;
      this.pivot(entering, column);
    }
    return false;
  }

  /** Changes the force of a row, and those of the columns that balance it */
  private addForce(row: number, amount: number): void {
    const { columns, forces } = this;
    const cells = this.table[row];
    forces[this.rows[row]] += amount;
    for (let j = 0; j < columns.length; j++) {
      forces[columns[j]] -= amount * cells[j];
    }
  }

  private addEntity(upperWeight: number, lowerWeight: number): number {
    this.upperWeights.push(upperWeight);
    this.lowerWeights.push(lowerWeight);
    return this.forces.push(0) - 1;
  }

  /** Swaps the entities of a row and a column */
  private pivot(row: number, column: number): void {
    const { columns, rows, deviations, table, places } = this;
    const source = table[row];
    const scale = -1 / source[column];
    source[column] = -1;
    const used: number[] = [];
    for (let j = 0; j < source.length; j++) {
      if (Math.abs(source[j]) > COEFFICIENT_EPSILON) {
        source[j] *= scale;
        used.push(j);
      } else {
        source[j] = 0;
      }
    }
    deviations[row] *= scale;

    for (let i = 0; i < rows.length; i++) {
      const target = table[i];
      const factor = target[column];
      if (i !== row && factor !== 0) {
        target[column] = 0;
        for (const j of used) {
          target[j] += factor * source[j];
        }
        deviations[i] += factor * deviations[row];
      }
    }

    const entity = rows[row];
    rows[row] = columns[column];
    columns[column] = entity;
    places[rows[row]] = ~row;
    places[entity] = column;
  }
}

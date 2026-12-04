import type { UILayer } from "../layers/UILayer/UILayer.js";
import { assertNotDestroyed } from "../miscellaneous/asserts.js";
import type { UISolverWrapperView } from "../wrappers/UISolverWrapper/UISolverWrapper.Internal.js";

export abstract class UIConstraint {
  /** Name used in solver conflict warnings. Empty by default. */
  public name: string;

  protected readonly solverWrapper: UISolverWrapperView;

  private destroyedInternal = false;

  /** @param layer Layer the constraint is added to */
  constructor(
    public readonly layer: UILayer,
    name?: string,
  ) {
    this.solverWrapper = this.layer.solverWrapper;
    this.name = name ?? "";
    this.layer.addConstraint(this);
  }

  /**
   * Whether the constraint is removed from its layer. A constraint is removed by its own
   * `destroy`, or together with an element it refers to or with its layer.
   */
  public get destroyed(): boolean {
    return this.destroyedInternal;
  }

  /** Removes constraint from its layer. Does nothing if the constraint is already destroyed. */
  public destroy(): void {
    if (this.destroyedInternal) {
      return;
    }
    this.destroyedInternal = true;
    this.destroyInternal();
    this.layer.removeConstraint(this);
  }

  /** Frees what the subclass holds. Called once, before the constraint leaves its layer. */
  protected destroyInternal(): void {}

  /**
   * Throws if the constraint is destroyed. Checked outside production builds only.
   * @param subject Name of the changed property for the error message
   */
  protected assertNotDestroyed(subject: string): void {
    assertNotDestroyed(this, "constraint", subject);
  }

  /** Whether the constraint refers to the solver variable with the given index */
  public abstract isUsingVariable(index: number): boolean;
}

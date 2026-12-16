import type { WebGLRenderer } from "three";

import { EPSILON } from "./math.js";

export function assertValidNumber(value: number, subject: string): void {
  if (process.env.NODE_ENV !== "production") {
    if (!Number.isFinite(value)) {
      throw new Error(`${subject}: value must be a finite number, got ${value}`);
    }

    if (Math.abs(value) > Number.MAX_SAFE_INTEGER) {
      throw new Error(`${subject}: value exceeds maximum safe integer range, got ${value}`);
    }
  }
}

export function assertVisibleText(value: string, subject: string): void {
  if (process.env.NODE_ENV !== "production") {
    if (value.trim() === "") {
      throw new Error(`${subject}: text must have visible characters`);
    }
  }
}

export function assertNotDestroyed(
  target: { readonly destroyed: boolean },
  kind: string,
  subject: string,
): void {
  if (process.env.NODE_ENV !== "production") {
    if (target.destroyed) {
      throw new Error(`${subject}: ${kind} is destroyed`);
    }
  }
}

/**
 * Validates a shader fits the vertex attribute budget of the device. A program over the budget
 * fails to link, which three.js only logs, and its mesh is not drawn.
 * @param required Number of vertex attribute locations the shader uses
 */
export function assertVertexAttributeBudget(
  renderer: WebGLRenderer,
  required: number,
  subject: string,
): void {
  if (process.env.NODE_ENV !== "production") {
    const available = renderer.capabilities.maxAttributes;
    if (required > available) {
      throw new Error(
        `${subject}: shader needs ${required} vertex attributes, the device supports ${available}`,
      );
    }
  }
}

/**
 * Validates a shader fits the varying budget of the device. A program over the budget fails to
 * link, which three.js only logs, and its mesh is not drawn.
 * @param required Number of varying rows (vec4 locations) the shader uses
 */
export function assertVaryingBudget(
  renderer: WebGLRenderer,
  required: number,
  subject: string,
): void {
  if (process.env.NODE_ENV !== "production") {
    const available = renderer.capabilities.maxVaryings;
    if (required > available) {
      throw new Error(
        `${subject}: shader needs ${required} varying vectors, the device supports ${available}`,
      );
    }
  }
}

export function assertValidPositiveNumber(value: number, subject: string): void {
  if (process.env.NODE_ENV !== "production") {
    assertValidNumber(value, subject);
    if (value < EPSILON) {
      throw new Error(
        `${subject}: value must be greater than or equal to ${EPSILON}, got ${value}`,
      );
    }
  }
}

export function assertValidNonNegativeNumber(value: number, subject: string): void {
  if (process.env.NODE_ENV !== "production") {
    assertValidNumber(value, subject);
    if (value < 0) {
      throw new Error(`${subject}: value must be greater than or equal to 0, got ${value}`);
    }
  }
}

export function assertValidUnitNumber(value: number, subject: string): void {
  if (process.env.NODE_ENV !== "production") {
    assertValidNumber(value, subject);
    if (value < 0 || value > 1) {
      throw new Error(`${subject}: value must be between 0 and 1, got ${value}`);
    }
  }
}

export function assertValidNonNegativeInteger(value: number, subject: string): void {
  if (process.env.NODE_ENV !== "production") {
    assertValidNonNegativeNumber(value, subject);
    if (!Number.isInteger(value)) {
      throw new Error(`${subject}: value must be an integer, got ${value}`);
    }
  }
}

/** Relational operators for constraints */
export enum UIRelation {
  /** Equality: LHS = RHS */
  EQUAL = 0,
  /** Less than or equal: LHS <= RHS */
  LESS_THAN = 1,
  /** Greater than or equal: LHS >= RHS */
  GREATER_THAN = 2,
}

/** EQUAL when undefined */
export function resolveRelation(relation?: UIRelation): UIRelation {
  return relation ?? UIRelation.EQUAL;
}

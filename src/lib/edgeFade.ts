/** Green mixed into an edge just under the minimum. Kept below 100 so only edges at the minimum get the full green. */
const MAX_GREEN = 75;

/** Color for an edge below the minimum: amber at 0%, greener as it nears the minimum. Undefined when it should stay gray. */
export function edgeFade(edge: number | null | undefined, floor: number): string | undefined {
  if (edge == null || edge < 0 || floor <= 0 || edge >= floor) return undefined;
  return `color-mix(in oklab, var(--color-pos) ${Math.round((edge / floor) * MAX_GREEN)}%, var(--color-warn))`;
}

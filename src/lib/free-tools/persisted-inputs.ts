/**
 * A visitor's numbers stay in their browser between visits.
 *
 * Both calculators promise that nothing is sent to a server, so localStorage is
 * the only place a returning visitor's numbers may live. This module holds the
 * pure part (what counts as a stored number) so it can be tested without a DOM.
 */
/**
 * Rebuild a fresh input object from a stored blob.
 *
 * Anything that is not a finite, non-negative number for a key we know about is
 * dropped, so a hand-edited or older entry can never put NaN into the maths.
 */
export function restoreInputs<T extends object>(initial: T, raw: string | null): T {
  if (!raw) return { ...initial };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...initial };
  }
  if (typeof parsed !== "object" || parsed === null) return { ...initial };

  const next = { ...initial };
  for (const key of Object.keys(initial) as (keyof T)[]) {
    const candidate = (parsed as Record<string, unknown>)[key as string];
    if (typeof candidate === "number" && Number.isFinite(candidate) && candidate >= 0) {
      next[key] = candidate as T[keyof T];
    }
  }
  return next;
}

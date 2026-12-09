/**
 * What one council request costs, in one place.
 *
 * The two council routes had two prices for the same idea: `/api/council/stream`
 * charged nothing at all, and `/api/council` charged `councilTurnCost()` (3 by
 * default, tunable by env) for a turn that runs one agent. Both now charge one
 * credit per agent the request asks for, and both take the ceiling from here so
 * a change to one cannot leave the other behind.
 */
export const MAX_COUNCIL_AGENTS = 5;

/** One credit per agent. A council request runs one model call per agent. */
export const COUNCIL_CREDITS_PER_AGENT = 1;

/**
 * Credits for a request that asks for `agentCount` agents, clamped to the
 * ceiling so a malformed count can never bill more than a real request.
 */
export function councilCredits(agentCount: number): number {
  const agents = Math.max(1, Math.min(Math.floor(agentCount), MAX_COUNCIL_AGENTS));
  return agents * COUNCIL_CREDITS_PER_AGENT;
}

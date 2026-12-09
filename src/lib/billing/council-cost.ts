/**
 * What one council request costs, in one place.
 *
 * The two council routes are two different products and are priced as such:
 *
 * - `/api/council/stream` runs a *dynamic* council, one model call per agent the
 *   request asks for, so it charges one credit per agent (`councilCredits`).
 * - `/api/council` runs the *fixed* multi-expert panel: one request, the whole
 *   panel, whatever the body names. It charges a flat price
 *   (`FIXED_COUNCIL_CREDITS`) rather than pricing the single agent the body
 *   happens to name.
 *
 * Both prices live here so a change to one cannot leave the other behind, and
 * neither route reads the old env-tunable per-turn price (`councilTurnCost`).
 */
export const MAX_COUNCIL_AGENTS = 5;

/** One credit per agent, for the dynamic council in `/api/council/stream`. */
export const COUNCIL_CREDITS_PER_AGENT = 1;

/**
 * The fixed panel in `/api/council` costs three credits per request. The
 * architect set this on 2026-12-09 (NEEDS_HUMAN #38): the route runs the whole
 * multi-expert panel for one request, so a flat three is the price of the panel,
 * not of the one agent named in the body.
 */
export const FIXED_COUNCIL_CREDITS = 3;

/**
 * Credits for a request that asks for `agentCount` agents, clamped to the
 * ceiling so a malformed count can never bill more than a real request.
 */
export function councilCredits(agentCount: number): number {
  const agents = Math.max(1, Math.min(Math.floor(agentCount), MAX_COUNCIL_AGENTS));
  return agents * COUNCIL_CREDITS_PER_AGENT;
}

/**
 * Public persona → real agent.
 *
 * The marketing page at /agents describes agents in a founder's language
 * ("محلل المنافسين", "المدير المالي") rather than by registry id. That copy is
 * written by hand, which is fine — but the claim "this agent exists and works"
 * is a fact, and a fact that lives only in a page's source drifts silently when
 * an agent is renamed or removed.
 *
 * So the mapping lives here, in one place, and `test/public-personas.test.ts`
 * asserts every id on the right-hand side is a real entry in AgentRegistry. A
 * persona that is absent from this map is presented as a planned capability, not
 * as something available today.
 */
export const PUBLIC_PERSONA_TO_AGENT: Record<string, string> = {
  // idea stage
  "idea-1": "idea-validator",
  "idea-2": "competitor-intel",
  "idea-3": "market-researcher",
  // startup stage
  "startup-1": "plan-builder",
  "startup-2": "cfo-agent",
  "startup-3": "legal-guide",
  "startup-4": "mistake-shield",
  "startup-5": "hiring-advisor",
  "startup-6": "brand-builder",
  // growth stage
  "growth-1": "opportunity-radar",
  "growth-2": "sales-coach",
  "growth-3": "marketing-strategist",
  "growth-4": "operations-manager",
  "growth-5": "success-museum",
  // scale stage
  "scale-1": "investment-advisor",
  "scale-2": "expansion-planner",
  "scale-3": "board-advisor",
  "scale-4": "real-estate",
};

export function isAgentAvailable(personaId: string): boolean {
  return personaId in PUBLIC_PERSONA_TO_AGENT;
}

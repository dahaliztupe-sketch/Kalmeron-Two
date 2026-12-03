import { describe, it, expect } from "vitest";
import { PUBLIC_PERSONA_TO_AGENT, isAgentAvailable } from "@/src/lib/agents/public-personas";
import { AgentRegistry } from "@/src/ai/agents/registry";

/**
 * The marketing page at /agents says a persona is "متاح الآن" when it appears in
 * PUBLIC_PERSONA_TO_AGENT. That badge is a promise, so the mapping has to point
 * at agents that actually exist.
 *
 * This is the guard for the class of bug that hit the department pages: a
 * hand-written roster that named 36 agents the registry has never heard of.
 */
describe("public personas map to real agents", () => {
  it("has a mapping", () => {
    expect(Object.keys(PUBLIC_PERSONA_TO_AGENT).length).toBeGreaterThan(0);
  });

  it("every mapped agent exists in the registry", () => {
    const missing = Object.entries(PUBLIC_PERSONA_TO_AGENT)
      .filter(([, agentId]) => !(agentId in AgentRegistry))
      .map(([persona, agentId]) => `${persona} → ${agentId}`);
    expect(missing, `personas claiming a non-existent agent: ${missing.join(", ")}`).toEqual([]);
  });

  it("reports availability only from the map", () => {
    const [persona, agentId] = Object.entries(PUBLIC_PERSONA_TO_AGENT)[0]!;
    expect(isAgentAvailable(persona)).toBe(true);
    expect(AgentRegistry[agentId]).toBeTruthy();
    expect(isAgentAvailable("a-persona-that-does-not-exist")).toBe(false);
  });
});

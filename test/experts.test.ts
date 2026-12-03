import { describe, it, expect } from "vitest";
import { EXPERTS } from "@/src/lib/seo/experts";
import { AgentRegistry } from "@/src/ai/agents/registry";

/**
 * The /ai-experts landing pages describe twelve AI experts. Each one names a
 * real agent in `agentId`, and this test keeps that honest.
 *
 * Three of the twelve slugs are marketing names, not agent ids
 * (`marketing-orchestrator`, `hr-orchestrator`, `compliance-officer`), which is
 * fine for URLs — but the agent behind them has to exist. Before this test,
 * those three pointed at nothing at all.
 */
describe("expert landing pages map to real agents", () => {
  it("has experts", () => {
    expect(EXPERTS.length).toBeGreaterThan(0);
  });

  it("every expert names an agent that exists", () => {
    const missing = EXPERTS.filter((e) => !(e.agentId in AgentRegistry)).map(
      (e) => `${e.slug} → ${e.agentId}`,
    );
    expect(missing, `experts with no agent: ${missing.join(", ")}`).toEqual([]);
  });

  it("slugs stay unique", () => {
    const slugs = EXPERTS.map((e) => e.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("related links point at experts that exist", () => {
    const slugs = new Set(EXPERTS.map((e) => e.slug));
    const dangling = EXPERTS.flatMap((e) =>
      e.relatedExpertSlugs.filter((r) => !slugs.has(r)).map((r) => `${e.slug} → ${r}`),
    );
    expect(dangling, `dangling related links: ${dangling.join(", ")}`).toEqual([]);
  });
});

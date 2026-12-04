import { describe, it, expect } from "vitest";
import { ENTERPRISE_DEPARTMENTS } from "@/src/ai/organization/enterprise/hierarchy";
import { AgentRegistry } from "@/src/ai/agents/registry";

/**
 * Every agent a founder can chat with should be findable in the org chart.
 *
 * Eight registered agents (contract reviewer, interview simulator, wellbeing
 * coach, persona generator, customer discovery, plan builder, insights
 * analyzer, cofounder coach) belonged to no department: they worked in chat and
 * were invisible everywhere a founder browses the company. This keeps the two
 * lists in step. A new agent either joins a department or is listed here with a
 * reason.
 */
const NOT_IN_A_DEPARTMENT: Readonly<Record<string, string>> = {
  "ceo-agent": "executive seat, not a department member",
  admin: "platform utility, not a founder-facing department agent",
  "general-chat": "fallback chat agent",
  "real-estate": "frozen feature (/real-estate redirects away)",
  "success-museum": "frozen feature (/success-museum redirects away)",
};

describe("department staffing", () => {
  const staffed = new Set(
    Object.values(ENTERPRISE_DEPARTMENTS).flatMap((dept) => dept.agents),
  );

  it("places every registry agent in a department or explains why not", () => {
    const unplaced = Object.keys(AgentRegistry).filter(
      (id) => !staffed.has(id) && !(id in NOT_IN_A_DEPARTMENT),
    );
    expect(unplaced, `unplaced agents: ${unplaced.join(", ")}`).toEqual([]);
  });

  it("never staffs a department with an agent that does not exist", () => {
    const ghosts = [...staffed].filter((id) => !(id in AgentRegistry));
    expect(ghosts, `departments list unknown agents: ${ghosts.join(", ")}`).toEqual([]);
  });

  it("keeps the exempt list honest", () => {
    const stale = Object.keys(NOT_IN_A_DEPARTMENT).filter(
      (id) => !(id in AgentRegistry) || staffed.has(id),
    );
    expect(stale, `exempt list is out of date: ${stale.join(", ")}`).toEqual([]);
  });
});

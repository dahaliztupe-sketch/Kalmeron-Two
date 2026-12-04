import { describe, it, expect } from "vitest";
import { ENTERPRISE_DEPARTMENTS, ENTERPRISE_EXECUTIVES } from "@/src/ai/organization/enterprise/hierarchy";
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

describe("executive reports", () => {
  const departments = Object.values(ENTERPRISE_DEPARTMENTS);

  it("never names a direct report that does not exist", () => {
    // The CEO reports to himself by role name (CFO, COO, ...); everyone else
    // lists agent ids. Both are valid, an invented key is not.
    const roles = new Set(Object.keys(ENTERPRISE_EXECUTIVES));
    const ghosts: string[] = [];
    for (const exec of Object.values(ENTERPRISE_EXECUTIVES)) {
      for (const id of exec.directReports) {
        if (id in AgentRegistry || roles.has(id)) continue;
        ghosts.push(`${exec.role}: ${id}`);
      }
    }
    expect(ghosts, `unknown direct reports: ${ghosts.join(", ")}`).toEqual([]);
  });

  it("has each department head reporting every agent in that department", () => {
    const gaps: string[] = [];
    for (const dept of departments) {
      const head = ENTERPRISE_EXECUTIVES[dept.head];
      const reports = new Set(head.directReports);
      for (const id of dept.agents) {
        if (id === head.agentId) continue;
        if (!reports.has(id)) gaps.push(`${dept.id}: ${id} missing from ${head.role} reports`);
      }
    }
    expect(gaps, `org chart and department pages disagree:\n${gaps.join("\n")}`).toEqual([]);
  });

  it("points every department at a real executive", () => {
    for (const dept of departments) {
      expect(ENTERPRISE_EXECUTIVES[dept.head], `${dept.id} has no executive`).toBeDefined();
    }
  });
});

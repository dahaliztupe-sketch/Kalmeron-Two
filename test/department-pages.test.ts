import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";
import { ENTERPRISE_DEPARTMENTS, ENTERPRISE_EXECUTIVES } from "@/src/ai/organization/enterprise/hierarchy";
import { AgentRegistry } from "@/src/ai/agents/registry";

/**
 * Every department in the org has a page, and every page has a department.
 *
 * Three departments (technology, strategy, monitoring) had no detail page at all
 * while the overview linked to them — those links 404'd. This test keeps the two
 * lists in step: add a department to the hierarchy and CI asks for its page.
 */
const PAGE = path.join("app", "(dashboard)", "departments", "[department]", "page.tsx");

async function curatedSlugs(): Promise<string[]> {
  const src = await fs.readFile(PAGE, "utf-8");
  return [...src.matchAll(/^ {2}([a-z]+): \{$/gm)].map((m) => m[1]!);
}

describe("department pages", () => {
  it("cover every department in the hierarchy", async () => {
    const curated = await curatedSlugs();
    const ids = Object.keys(ENTERPRISE_DEPARTMENTS);
    const missing = ids.filter((id) => !curated.includes(id));
    expect(missing, `departments with no page: ${missing.join(", ")}`).toEqual([]);
  });

  it("do not describe departments that do not exist", async () => {
    const curated = await curatedSlugs();
    const ids = new Set(Object.keys(ENTERPRISE_DEPARTMENTS));
    const extra = curated.filter((id) => !ids.has(id));
    expect(extra, `pages for unknown departments: ${extra.join(", ")}`).toEqual([]);
  });

  it("are headed by an executive who exists", () => {
    for (const [id, dept] of Object.entries(ENTERPRISE_DEPARTMENTS)) {
      expect(ENTERPRISE_EXECUTIVES[dept.head], `${id} is headed by unknown role ${dept.head}`).toBeDefined();
      const head = ENTERPRISE_EXECUTIVES[dept.head];
      expect(head.agentId in AgentRegistry, `${id} head ${head.agentId} is not a registered agent`).toBe(true);
    }
  });

  it("only staff departments with real agents", () => {
    for (const [id, dept] of Object.entries(ENTERPRISE_DEPARTMENTS)) {
      const unknown = dept.agents.filter((a) => !(a in AgentRegistry));
      expect(unknown, `${id} lists unknown agents: ${unknown.join(", ")}`).toEqual([]);
    }
  });
});

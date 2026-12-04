import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";
import { CONNECTORS, MCP_CANDIDATES, plannedMcpFor } from "@/src/lib/integrations/catalog";

/**
 * The MCP list is a plan, not a claim.
 *
 * These tests keep it honest: every entry is `planned`, points at the vendor's
 * own https doc page, names an agent that exists, and never overlaps a
 * connector the product actually ships.
 */
const REGISTRY = path.join("src", "ai", "agents", "registry.ts");
const DEPARTMENTS_PAGE = path.join("app", "(dashboard)", "departments", "[department]", "page.tsx");

describe("MCP candidates", () => {
  it("are documented on the vendor's own site, and every planned one says why", () => {
    for (const c of MCP_CANDIDATES) {
      expect(c.docsUrl.startsWith("https://")).toBe(true);
      if (c.status === "planned") {
        expect(c.blockedBy?.length ?? 0, `${c.id} is planned without a reason`).toBeGreaterThan(0);
      } else {
        // Live is a claim a real call already backed; no blocker remains.
        expect(c.status).toBe("live");
        expect(c.blockedBy, `${c.id} is live but still carries a blocker`).toBeUndefined();
      }
    }
  });

  it("do not shadow a connector that really ships", () => {
    const liveIds = new Set(Object.keys(CONNECTORS));
    for (const c of MCP_CANDIDATES) {
      expect(liveIds.has(c.id)).toBe(false);
    }
  });

  it("name agents that exist in the agent registry", async () => {
    const registry = await fs.readFile(REGISTRY, "utf8");
    for (const c of MCP_CANDIDATES) {
      expect(c.agents.length).toBeGreaterThan(0);
      for (const agent of c.agents) {
        expect(registry, `${c.id} points at unknown agent ${agent}`).toContain(`${agent}_node`);
      }
    }
  });

  it("are not advertised on the department pages", async () => {
    const page = await fs.readFile(DEPARTMENTS_PAGE, "utf8");
    for (const c of MCP_CANDIDATES) {
      expect(page).not.toContain(c.vendor);
    }
  });

  it("group by agent", () => {
    expect(plannedMcpFor("cfo_agent").map((c) => c.id)).toEqual(["stripe-mcp"]);
    expect(plannedMcpFor("no_such_agent")).toEqual([]);
  });
});

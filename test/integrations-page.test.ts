import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import {
  CONNECTORS,
  MCP_CANDIDATES,
  AGENT_ROLE_AR,
  agentRoleAr,
} from "@/src/lib/integrations/catalog";

/**
 * `/integrations` is the page that promises a reader which tools work and which
 * do not. Two ways it can lie: it can list a tool that has no code behind it as
 * "connected", or it can print an internal slug to a reader. Both are checked
 * here, on the data and on the page source.
 */
const PAGE = "app/integrations/page.tsx";

async function pageSource(): Promise<string> {
  return fs.readFile(PAGE, "utf-8");
}

describe("integrations page", () => {
  it("draws both lists from the catalog instead of hardcoding them", async () => {
    const src = await pageSource();
    expect(src).toContain("CONNECTORS");
    expect(src).toContain("MCP_CANDIDATES");
    // A hardcoded vendor name would drift the moment the catalog changes.
    for (const m of MCP_CANDIDATES) {
      expect(src, `${m.vendor} is written into the page`).not.toContain(m.vendor);
    }
  });

  it("names every planned server's agent in Arabic, never as a slug", async () => {
    const src = await pageSource();
    for (const m of MCP_CANDIDATES) {
      for (const agent of m.agents) {
        const label = agentRoleAr(agent);
        expect(label, `no Arabic role for ${agent} in AGENT_ROLE_AR`).toBeTruthy();
        expect(src, `the page prints the raw slug ${agent}`).not.toContain(agent);
      }
    }
  });

  it("keeps every planned server out of the connected list", async () => {
    // The live section renders Object.values(CONNECTORS); the planned section
    // renders MCP_CANDIDATES. Nothing may appear in both.
    const liveIds = new Set(Object.keys(CONNECTORS));
    for (const m of MCP_CANDIDATES) {
      expect(liveIds.has(m.id), `${m.id} is claimed as live`).toBe(false);
      if (m.status === "planned") {
        expect(m.blockedBy?.trim().length ?? 0).toBeGreaterThan(0);
      } else {
        expect(m.status).toBe("live");
      }
    }
  });

  it("labels every planned card as not connected", async () => {
    const src = await pageSource();
    const label = /const PLANNED_LABEL = "([^"]+)"/.exec(src)?.[1];
    expect(label, "the page has no planned label").toBeTruthy();
    expect(label).toContain("غير موصول");
    expect(src, "the planned label is defined but never rendered").toContain("{PLANNED_LABEL}");
  });

  it("gives every role label to an agent that exists in the catalog", () => {
    const agents = new Set(MCP_CANDIDATES.flatMap((m) => m.agents));
    for (const slug of Object.keys(AGENT_ROLE_AR)) {
      expect(agents.has(slug), `${slug} has a label but no planned server`).toBe(true);
    }
  });
});

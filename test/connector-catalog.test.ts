import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";
import { CONNECTORS, connectorNames, type ConnectorId } from "@/src/lib/integrations/catalog";

/**
 * The department pages may only advertise connectors that exist in the repo.
 *
 * They used to list HubSpot, Notion, Jira, GitHub, QuickBooks, Zendesk and
 * Google Sheets as live integrations. None of those has a module here, so the
 * page was claiming connections the product does not have. These tests keep the
 * claim tied to the filesystem.
 */
const PAGE = path.join("app", "(dashboard)", "departments", "[department]", "page.tsx");

/** Tools the page used to advertise with no connector behind them. */
const NEVER_CLAIMED = [
  "HubSpot",
  "Notion",
  "Jira",
  "QuickBooks",
  "Zendesk",
  "Freshdesk",
  "Google Sheets",
  "Bayt.com",
  "LinkedIn Jobs",
  "Sentry",
  "Vercel Analytics",
];

describe("connector catalog", () => {
  it("points every entry at a module that exists", async () => {
    for (const connector of Object.values(CONNECTORS)) {
      const exists = await fs
        .stat(connector.moduleFile)
        .then((s) => s.isFile())
        .catch(() => false);
      expect(exists, `${connector.id} points at missing ${connector.moduleFile}`).toBe(true);
    }
  });

  it("resolves ids to display names", () => {
    expect(connectorNames(["web-search"])).toEqual([CONNECTORS["web-search"].nameAr]);
    expect(connectorNames([])).toEqual([]);
  });

  it("does not let the department page claim a connector nobody built", async () => {
    const src = await fs.readFile(PAGE, "utf-8");
    const claimed = NEVER_CLAIMED.filter((tool) => src.includes(tool));
    expect(claimed, `page still claims: ${claimed.join(", ")}`).toEqual([]);
  });

  it("only references connector ids that are in the catalog", async () => {
    const src = await fs.readFile(PAGE, "utf-8");
    const ids = [...src.matchAll(/"([a-z][a-z-]+)"(?=[,\]])/g)]
      .map((m) => m[1]!)
      .filter((id) => /^(docusign|google-ads|meta-ads|tiktok-ads|omnichannel|web-search)$/.test(id));
    const unknown = ids.filter((id) => !(id in CONNECTORS));
    expect(unknown, `unknown connector ids: ${unknown.join(", ")}`).toEqual([]);
    expect(new Set(ids as ConnectorId[]).size).toBeGreaterThan(0);
  });
});

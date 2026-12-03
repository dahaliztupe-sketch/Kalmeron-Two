import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * The approvals flow has three pieces that must stay connected: the agent-side
 * registry, the HTTP route, and the page a founder actually opens. Each one has
 * existed while another was missing, and nothing failed when they drifted apart:
 * agents could request actions nobody could approve.
 */
const PAGE = path.join("app", "inbox", "_page-client.tsx");
const ROUTE = path.join("app", "api", "actions", "inbox", "route.ts");
const NAV = path.join("src", "lib", "navigation.ts");
const REGISTRY = path.join("src", "ai", "actions", "registry.ts");

describe("approvals wiring", () => {
  it("has a page that talks to the inbox route", async () => {
    const page = await fs.readFile(PAGE, "utf-8");
    expect(page).toContain("/api/actions/inbox");
    expect(page).toContain("approve");
    expect(page).toContain("reject");
  });

  it("has a route that reads and decides through the registry", async () => {
    const route = await fs.readFile(ROUTE, "utf-8");
    expect(route).toContain("listInbox");
    expect(route).toContain("decideAction");
  });

  it("keeps the registry able to request, decide and list", async () => {
    const registry = await fs.readFile(REGISTRY, "utf-8");
    for (const fn of ["export async function requestAction", "export async function decideAction", "export async function listInbox"]) {
      expect(registry, `registry lost ${fn}`).toContain(fn);
    }
  });

  it("links the page from the sidebar", async () => {
    const nav = await fs.readFile(NAV, "utf-8");
    expect(nav).toContain('href: "/inbox"');
  });
});

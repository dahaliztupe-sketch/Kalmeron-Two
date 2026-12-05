/**
 * Saved plans were reachable only through the share link printed once on
 * /validate. These checks keep the listing route, the store helper and the page
 * wired together, so a saved plan cannot become unreachable again.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

describe("saved plans listing", () => {
  it("the store can list a user's plans", () => {
    const store = read("src/lib/plan/store.ts");
    expect(store).toMatch(/export async function listPlans/);
    expect(store).toMatch(/where\("userId", "==", userId\)/);
  });

  it("GET /api/plans requires a signed-in user", () => {
    const route = read("app/api/plans/route.ts");
    expect(route).toMatch(/export async function GET/);
    expect(route).toContain("auth_required");
    expect(route).toContain("listPlans");
  });

  it("the page lists plans and links each one to its public page", () => {
    const page = read("app/(dashboard)/plans/page.tsx");
    expect(page).toContain('fetch("/api/plans"');
    expect(page).toContain("/p/${p.id}");
    expect(page).toContain("خططي المحفوظة");
  });

  it("the sidebar links to the page", () => {
    expect(read("src/lib/navigation.ts")).toContain('href: "/plans"');
  });

  it("the save confirmation links to the saved plans page", () => {
    const page = read("app/validate/_validate-client.tsx");
    expect(page).toContain('href="/plans"');
  });
});

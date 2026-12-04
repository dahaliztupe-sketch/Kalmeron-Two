import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";

/**
 * /api/version exists so a deploy can be verified from outside.
 *
 * Health returning 200 proves nothing about which build answered: the previous
 * deployment answers identically. During a deploy that silently stopped landing,
 * that gap cost an hour of guessing. This keeps the endpoint honest and keeps it
 * free of anything sensitive.
 */
const FILE = "app/api/version/route.ts";

describe("/api/version", () => {
  it("reports the deployment identity", async () => {
    const src = await fs.readFile(FILE, "utf-8");
    for (const key of [
      "VERCEL_GIT_COMMIT_SHA",
      "VERCEL_GIT_COMMIT_REF",
      "VERCEL_ENV",
      "VERCEL_DEPLOYMENT_ID",
    ]) {
      expect(src, `missing ${key}`).toContain(key);
    }
    expect(src).toContain("no-store");
  });

  it("returns no secret-shaped environment values", async () => {
    const src = await fs.readFile(FILE, "utf-8");
    const referenced = [...src.matchAll(/process\.env\.([A-Z0-9_]+)/g)].map((m) => m[1]);
    const allowed = new Set([
      "VERCEL_GIT_COMMIT_SHA",
      "VERCEL_GIT_COMMIT_REF",
      "VERCEL_GIT_REPO_SLUG",
      "VERCEL_ENV",
      "VERCEL_DEPLOYMENT_ID",
      "VERCEL_REGION",
    ]);
    const unexpected = referenced.filter((key) => !allowed.has(key));
    expect(unexpected, `unexpected env reads: ${unexpected.join(", ")}`).toEqual([]);
  });
});

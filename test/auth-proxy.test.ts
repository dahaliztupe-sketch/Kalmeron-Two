import { describe, it, expect } from "vitest";

/**
 * The Firebase auth handler is proxied through our own origin so the sign-in
 * popup/redirect is first-party. If these rewrites disappear, sign-in silently
 * goes back to failing in browsers that block third-party storage, and nothing
 * else in the suite would notice.
 */
async function rewrites(): Promise<{ source: string; destination: string }[]> {
  const mod = await import("../next.config");
  const cfg = (mod.default ?? mod) as { rewrites?: () => Promise<unknown> };
  const rw = await cfg.rewrites?.();
  return (Array.isArray(rw) ? rw : []) as { source: string; destination: string }[];
}

describe("firebase auth proxy rewrites", () => {
  it("proxies /__/auth/* to the project's firebaseapp.com host", async () => {
    const r = (await rewrites()).find((x) => x.source === "/__/auth/:path*");
    expect(r).toBeDefined();
    expect(r!.destination).toMatch(/^https:\/\/[a-z0-9-]+\.firebaseapp\.com\/__\/auth\/:path\*$/);
  });

  it("proxies /__/firebase/* as well", async () => {
    const r = (await rewrites()).find((x) => x.source === "/__/firebase/:path*");
    expect(r).toBeDefined();
    expect(r!.destination).toMatch(/^https:\/\/[a-z0-9-]+\.firebaseapp\.com\/__\/firebase\/:path\*$/);
  });

  it("never proxies to the app's own origin (that would loop)", async () => {
    for (const r of await rewrites()) expect(r.destination).not.toMatch(/vercel\.app/);
  });
});

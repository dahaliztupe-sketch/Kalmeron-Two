import { describe, it, expect } from "vitest";
import { resolveBaseUrl } from "@/src/lib/site";

describe("resolveBaseUrl", () => {
  it("uses the Replit dev domain when present", () => {
    expect(resolveBaseUrl({ REPLIT_DEV_DOMAIN: "abc.kirk.replit.dev", NEXT_PUBLIC_APP_URL: "https://example.com" }))
      .toBe("https://abc.kirk.replit.dev");
  });

  it("prefers an explicit NEXT_PUBLIC_APP_URL, once a domain exists", () => {
    expect(resolveBaseUrl({ NEXT_PUBLIC_APP_URL: "https://kalmeron.example/" }))
      .toBe("https://kalmeron.example");
  });

  it("falls back to Vercel's own production host instead of a domain nobody owns", () => {
    // This is the regression: a hardcoded kalmeron.app used to win here and
    // robots.txt advertised a Host that does not resolve.
    expect(resolveBaseUrl({ VERCEL_PROJECT_PRODUCTION_URL: "kalmeron-two.vercel.app" }))
      .toBe("https://kalmeron-two.vercel.app");
  });

  it("never returns a kalmeron.app URL without an explicit setting", () => {
    for (const env of [{}, { VERCEL_URL: "kalmeron-two-abc.vercel.app" }]) {
      expect(resolveBaseUrl(env)).not.toContain("kalmeron.app");
    }
  });
});

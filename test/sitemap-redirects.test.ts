import { describe, it, expect } from "vitest";
import fs from "node:fs";
import sitemap from "@/app/sitemap";
import { REDIRECTED_PATHS, isRedirectedPath } from "@/src/lib/seo/redirected-paths";

describe("sitemap vs redirects", () => {
  it("REDIRECTED_PATHS covers every redirect source in next.config.ts", () => {
    const nc = fs.readFileSync("next.config.ts", "utf8");
    const srcs = [...nc.matchAll(/source:\s*'([^']+)'/g)].map((m) => m[1])
      .filter((s) => s.startsWith("/") && !s.startsWith("/(") && !s.startsWith("/__"));
    const missing = srcs.map((s) => s.split("/:")[0]).filter((b) => !REDIRECTED_PATHS.includes(b));
    expect(missing).toEqual([]);
  });
  it("sitemap lists no redirected URL", () => {
    const bad = sitemap().filter((e) => isRedirectedPath(new URL(e.url).pathname)).map((e) => e.url);
    expect(bad).toEqual([]);
    expect(sitemap().length).toBeGreaterThan(5);
  });
  it("matches whole segments only", () => {
    expect(isRedirectedPath("/glossary/x")).toBe(true);
    expect(isRedirectedPath("/glossaryx")).toBe(false);
  });
});

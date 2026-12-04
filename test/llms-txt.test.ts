import { describe, it, expect } from "vitest";
import { GET } from "@/app/llms.txt/route";
import { isRedirectedPath } from "@/src/lib/seo/redirected-paths";

const SITE = "https://kalmeron-two.vercel.app";

/**
 * /llms.txt is read by AI crawlers, so a dead link there is a promise we break
 * silently. The industries and comparison pages were removed and redirect home;
 * this holds the file to links that actually resolve.
 */
describe("/llms.txt", () => {
  it("never links a path that redirects", async () => {
    const text = await (await GET()).text();
    const urls = [...text.matchAll(/\]\((https?:\/\/[^)]+)\)/g)].map((m) => m[1]);
    expect(urls.length).toBeGreaterThan(10);

    const allowedAssets = ["/sitemap.xml", "/robots.txt"];
    for (const url of urls) {
      const path = url.replace(SITE, "");
      if (path === "" || allowedAssets.includes(path)) continue;
      expect(isRedirectedPath(path), `llms.txt links ${path}`).toBe(false);
    }
  });

  it("no longer advertises the removed sections", async () => {
    const text = await (await GET()).text();
    expect(text).not.toContain("/industries/");
    expect(text).not.toContain("/compare/");
  });
});

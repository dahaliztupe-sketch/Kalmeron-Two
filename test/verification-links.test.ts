import { describe, it, expect } from "vitest";
import { verificationLinks, verificationMarkdown } from "@/src/lib/plan/verification-links";

/**
 * The analysis has no web access, so every fact it says the founder must check
 * becomes a search link. These tests pin the two things that would make the
 * links useless or dishonest: a broken URL, and a link that pretends to be a
 * finding.
 */

describe("verificationLinks", () => {
  it("turns each fact into a Google search URL with the query encoded", () => {
    const links = verificationLinks(["سعر ترخيص شركة في مصر"]);
    expect(links).toHaveLength(1);
    expect(links[0].fact).toBe("سعر ترخيص شركة في مصر");
    const url = new URL(links[0].url);
    expect(url.host).toBe("www.google.com");
    expect(url.pathname).toBe("/search");
    expect(url.searchParams.get("q")).toBe("سعر ترخيص شركة في مصر");
    expect(url.searchParams.get("hl")).toBe("ar");
    expect(url.searchParams.get("gl")).toBe("eg");
  });

  it("keeps the fact readable but shortens a very long query", () => {
    const long = "أ".repeat(400);
    const [link] = verificationLinks([long], { maxQueryLength: 50 });
    expect(link.fact.length).toBeLessThanOrEqual(300);
    expect(new URL(link.url).searchParams.get("q")!.length).toBe(50);
  });

  it("drops blanks and repeats, and collapses whitespace", () => {
    const links = verificationLinks(["", "   ", "سعر  الترخيص\nفي مصر", "سعر الترخيص في مصر"]);
    expect(links).toHaveLength(1);
    expect(links[0].fact).toBe("سعر الترخيص في مصر");
  });

  it("does not claim a source: the URL is a search, not a citation", () => {
    const links = verificationLinks(["أي شيء"]);
    // No result, no snippet, no "source" field: a link is all this is.
    expect(Object.keys(links[0]).sort()).toEqual(["fact", "url"]);
  });

  it("returns an empty list when there is nothing to verify", () => {
    expect(verificationLinks([])).toEqual([]);
  });
});

describe("verificationMarkdown", () => {
  it("writes a clickable bullet per fact", () => {
    const md = verificationMarkdown(verificationLinks(["سعر الترخيص"]));
    expect(md).toContain("- سعر الترخيص — [ابحث للتحقق](https://www.google.com/search?");
  });

  it("writes nothing when the list is empty", () => {
    expect(verificationMarkdown([])).toBe("");
  });
});

import { describe, it, expect } from "vitest";
import { TEMPLATES, getTemplateDownloadFormat } from "@/src/lib/seo/templates";
import { XLSX_TEMPLATE_SLUGS } from "@/src/lib/templates/xlsx";
import { buildTemplateMarkdown } from "@/src/lib/templates/markdown";

/**
 * Every template page offers one download button, so every template has to
 * hand back something usable. These tests hold the helper to what the route
 * can actually produce, and keep the advertised count honest.
 */
describe("template downloads", () => {
  it("gives Word and Excel templates their native file", () => {
    for (const t of TEMPLATES) {
      if (t.format === "docx") expect(getTemplateDownloadFormat(t)).toBe("docx");
      if (t.format === "xlsx") expect(getTemplateDownloadFormat(t)).toBe("xlsx");
    }
  });

  it("gives every other format the Markdown outline", () => {
    const others = TEMPLATES.filter((t) => t.format !== "docx" && t.format !== "xlsx");
    expect(others.length).toBeGreaterThan(0);
    for (const t of others) {
      expect(getTemplateDownloadFormat(t)).toBe("markdown");
    }
  });

  it("has a builder for every xlsx template it claims to serve", () => {
    const xlsxSlugs = TEMPLATES.filter((t) => t.format === "xlsx")
      .map((t) => t.slug)
      .sort();
    expect(xlsxSlugs).toEqual([...XLSX_TEMPLATE_SLUGS].sort());
  });

  it("builds a non-empty outline for every template that falls back to Markdown", () => {
    const fallbacks = TEMPLATES.filter((t) => getTemplateDownloadFormat(t) === "markdown");
    for (const t of fallbacks) {
      const md = buildTemplateMarkdown(t);
      expect(md).toContain(t.titleAr);
      expect(md.length).toBeGreaterThan(200);
    }
  });
});

describe("template agent links", () => {
  it("resolves every template's assistant to a real expert page", async () => {
    const { getExpertForAgentSlug } = await import("@/src/lib/seo/experts");
    for (const t of TEMPLATES) {
      const expert = getExpertForAgentSlug(t.agentSlug);
      expect(expert, `${t.slug} points at ${t.agentSlug}`).toBeDefined();
    }
  });
});

describe("use-case agent links", () => {
  it("names every participating assistant in Arabic", async () => {
    const { USE_CASES } = await import("@/src/lib/seo/use-cases");
    const { getExpertForAgentSlug } = await import("@/src/lib/seo/experts");
    for (const uc of USE_CASES) {
      for (const agent of uc.primaryAgents) {
        expect(getExpertForAgentSlug(agent), `${uc.slug} → ${agent}`).toBeDefined();
      }
    }
  });
});

import { describe, it, expect } from "vitest";
import {
  TEMPLATES,
  getDownloadableTemplates,
  isTemplateDownloadable,
} from "@/src/lib/seo/templates";
import { XLSX_TEMPLATE_SLUGS } from "@/src/lib/templates/xlsx";

/**
 * The free-tools hub tells visitors how many templates they can download right
 * now. That number is computed from `getDownloadableTemplates()`, so these
 * tests keep the helper honest against what the route can actually produce.
 */
describe("template download availability", () => {
  it("counts only the formats the download route can produce", () => {
    const downloadable = getDownloadableTemplates();
    expect(downloadable.length).toBeGreaterThan(0);
    for (const t of downloadable) {
      expect(["docx", "xlsx", "notion"]).toContain(t.format);
    }
  });

  it("marks the formats with no file behind them as not downloadable", () => {
    const blocked = TEMPLATES.filter((t) => !isTemplateDownloadable(t));
    for (const t of blocked) {
      expect(["pptx", "figma", "pdf"]).toContain(t.format);
    }
    // The two the copy used to over-count: a pitch deck and a Figma canvas.
    expect(blocked.length).toBeGreaterThan(0);
  });

  it("has a builder for every xlsx template it counts as downloadable", () => {
    const xlsxSlugs = TEMPLATES.filter((t) => t.format === "xlsx")
      .map((t) => t.slug)
      .sort();
    expect(xlsxSlugs).toEqual([...XLSX_TEMPLATE_SLUGS].sort());
  });
});

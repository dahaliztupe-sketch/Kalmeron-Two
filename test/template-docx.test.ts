import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { TEMPLATES } from "@/src/lib/seo/templates";
import { templateDocBuffer, templateFileName } from "@/src/lib/templates/docx";
import { buildTemplateMarkdown, templateMarkdownFileName } from "@/src/lib/templates/markdown";

/**
 * The template pages promised a Word deliverable and shipped none. These tests
 * hold the download to something a person can actually open.
 */
describe("template .docx", () => {
  const docxTemplates = TEMPLATES.filter((t) => t.format === "docx");

  it("there is at least one Word template to build", () => {
    expect(docxTemplates.length).toBeGreaterThan(0);
  });

  it("builds every Word template without throwing", async () => {
    for (const t of docxTemplates) {
      const buf = await templateDocBuffer(t);
      // A .docx is a zip: it starts with "PK".
      expect(buf.subarray(0, 2).toString("latin1"), `${t.slug} is not a zip`).toBe("PK");
      expect(buf.byteLength, `${t.slug} is suspiciously small`).toBeGreaterThan(2000);
    }
  });

  it("names the file after the template, so two downloads never collide", () => {
    for (const t of docxTemplates) {
      expect(templateFileName(t)).toBe(`${t.slug}.docx`);
    }
  });

  it("builds different files for different templates, so content is not hard-coded", async () => {
    const [a, b] = docxTemplates;
    expect(b, "need two Word templates to compare").toBeTruthy();
    const [bufA, bufB] = await Promise.all([templateDocBuffer(a), templateDocBuffer(b)]);
    expect(bufA.equals(bufB)).toBe(false);
  });

  it("every Word template has sections and outcomes to fill", () => {
    for (const t of docxTemplates) {
      expect(t.sections.length, `${t.slug} has no sections`).toBeGreaterThan(0);
      expect(t.outcomes.length, `${t.slug} has no outcomes`).toBeGreaterThan(0);
    }
  });
});

describe("templates index copy", () => {
  const index = fs.readFileSync("app/templates/page.tsx", "utf-8");

  it("does not still claim Word downloads are unavailable", () => {
    expect(index).not.toContain("تنزيل ملف DOCX");
  });

  it("counts the downloadable templates instead of hard-coding a number", () => {
    expect(index).toContain("docxCount");
    expect(index).toMatch(/format === 'docx'/);
  });
});

describe("Notion templates as Markdown", () => {
  const notion = TEMPLATES.filter((t) => t.format === "notion");

  it("there is at least one Notion template", () => {
    expect(notion.length).toBeGreaterThan(0);
  });

  it("every Notion template builds a Markdown outline with its sections", () => {
    for (const t of notion) {
      const md = buildTemplateMarkdown(t);
      expect(md.startsWith(`# ${t.titleAr}`), `${t.slug} missing title`).toBe(true);
      for (const s of t.sections) {
        expect(md, `${t.slug} missing section ${s.title}`).toContain(s.title);
      }
      expect(md, `${t.slug} does not say it is an outline`).toContain("هذا الملف هيكل، لا خطة مكتملة");
      expect(md.trim().length).toBeGreaterThan(200);
    }
  });

  it("names the Markdown file after the template", () => {
    expect(templateMarkdownFileName(notion[0])).toBe(`${notion[0].slug}.md`);
  });
});

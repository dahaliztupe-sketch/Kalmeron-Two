import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { TEMPLATES } from "@/src/lib/seo/templates";
import { templateDocBuffer, templateFileName } from "@/src/lib/templates/docx";
import { buildTemplateMarkdown, templateMarkdownFileName } from "@/src/lib/templates/markdown";
import { buildFinancialModelXlsx, XLSX_TEMPLATE_SLUGS } from "@/src/lib/templates/xlsx";
import { buildCapTableXlsx } from "@/src/lib/templates/xlsx-captable";
import { buildCompensationBandsXlsx } from "@/src/lib/templates/xlsx-compensation";
import { buildKpiDashboardXlsx } from "@/src/lib/templates/xlsx-kpi";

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

describe("financial model spreadsheet", () => {
  it("builds a real xlsx and every month after the first is a formula", async () => {
    const ExcelJS = (await import("exceljs")).default;
    const buffer = await buildFinancialModelXlsx();
    expect(buffer.subarray(0, 2).toString("latin1")).toBe("PK");

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("النموذج");
    expect(ws, "sheet missing").toBeTruthy();

    const formulaOf = (addr: string): string => {
      const v = ws!.getCell(addr).value as { formula?: string } | null;
      return v && typeof v === "object" && "formula" in v ? String(v.formula) : "";
    };

    // Month 1 pulls from the assumptions, later months chain off the previous one.
    expect(formulaOf("B12")).toContain("$B$5");
    expect(formulaOf("C12")).toContain("$B$6");
    expect(formulaOf("S12")).toContain("R12");
    expect(formulaOf("B13")).toContain("$B$4");
    expect(formulaOf("S17")).toContain("R17");
    expect(formulaOf("B19")).toContain("$B$9");

    // Break-even is derived, not typed in.
    const breakEven = ws!.getCell("B19").value as { formula?: string };
    expect(breakEven.formula).toBeTruthy();
  });
});

describe("cap table spreadsheet", () => {
  it("derives percentages and the priced round instead of typing them", async () => {
    const ExcelJS = (await import("exceljs")).default;
    const buffer = await buildCapTableXlsx();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("جدول الملكية");
    expect(ws, "sheet missing").toBeTruthy();

    const formulaOf = (addr: string): string => {
      const v = ws!.getCell(addr).value as { formula?: string } | null;
      return v && typeof v === "object" && "formula" in v ? String(v.formula) : "";
    };

    // Ownership percentages are formulas, never typed numbers.
    for (const row of [5, 6, 7, 8, 9]) {
      expect(formulaOf(`C${row}`), `C${row} is not a formula`).toContain("$B$11");
    }
    expect(formulaOf("B11")).toContain("SUM(");
    expect(formulaOf("B16")).toContain("B14/B11");
    expect(formulaOf("B17")).toContain("B15/B16");
    expect(formulaOf("B18")).toBe("B11+B17");
    expect(formulaOf("B19")).toContain("B17/B18");
    expect(formulaOf("B20")).toBe("B14+B15");
  });
});

describe("compensation bands spreadsheet", () => {
  it("derives midpoints, spreads and the position-in-band lookup", async () => {
    const ExcelJS = (await import("exceljs")).default;
    const buffer = await buildCompensationBandsXlsx();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("هيكل الرواتب");
    expect(ws, "sheet missing").toBeTruthy();

    const formulaOf = (addr: string): string => {
      const v = ws!.getCell(addr).value as { formula?: string } | null;
      return v && typeof v === "object" && "formula" in v ? String(v.formula) : "";
    };

    // Midpoint and spread are derived from the two inputs.
    expect(formulaOf("C4")).toBe("(B4+D4)/2");
    expect(formulaOf("E8")).toContain("(D8-B8)/B8");
    // The person's position uses a lookup against the level, not a typed band.
    expect(formulaOf("B13")).toContain("MATCH($B$11");
    expect(formulaOf("B15")).toContain("MATCH($B$11");
    expect(formulaOf("B16")).toContain("MATCH($B$11");
  });
});

describe("KPI dashboard spreadsheet", () => {
  it("derives customers, MRR, LTV and the ratio from four inputs", async () => {
    const ExcelJS = (await import("exceljs")).default;
    const buffer = await buildKpiDashboardXlsx();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("مؤشرات الأداء");
    expect(ws, "sheet missing").toBeTruthy();

    const formulaOf = (addr: string): string => {
      const v = ws!.getCell(addr).value as { formula?: string } | null;
      return v && typeof v === "object" && "formula" in v ? String(v.formula) : "";
    };

    expect(formulaOf("C11")).toContain("B11*1.15"); // visitor growth is a formula
    expect(formulaOf("B12")).toContain("$B$4"); // conversion rate input
    expect(formulaOf("C13")).toContain("B13"); // active customers chain
    expect(formulaOf("C14")).toContain("$B$5"); // MRR from price
    expect(formulaOf("B16")).toContain("$B$5/$B$6"); // LTV
    expect(formulaOf("B17")).toContain("$B$7"); // ratio against CAC
  });
});

describe("template pages point at the free tool", () => {
  it("both the index and every template page link to the signed-out calculator", () => {
    for (const file of ["app/templates/page.tsx", "app/templates/[slug]/page.tsx"]) {
      const src = fs.readFileSync(file, "utf-8");
      expect(src, `${file} does not link the free tool`).toContain("/free-tools/cash-runway");
    }
  });
});

describe("free tool links back to the templates", () => {
  it("the calculator offers a downloadable template as a next step", () => {
    const src = fs.readFileSync("app/free-tools/cash-runway/_client.tsx", "utf-8");
    expect(src).toContain('href="/templates"');
  });
});

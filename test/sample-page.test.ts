import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { SAMPLE_PLAN } from "@/src/lib/seo/sample-plan";

/**
 * /sample publishes one real model output. The honest-sample contract: the
 * content lives in one data file, the page renders it rather than copying it,
 * and the framing always says the sample is real, unedited, dated, and not a
 * promise — because a sample becomes a promise the moment the model changes
 * (gap analysis P1-6).
 */

const page = fs.readFileSync(path.join(path.resolve(__dirname, ".."), "app/sample/page.tsx"), "utf8");

describe("sample page", () => {
  it("renders from the data file instead of hardcoding the output", () => {
    expect(page).toContain('from "@/src/lib/seo/sample-plan"');
    expect(page).not.toContain("السائقون في المحافظات قد يرفضون");
  });

  it("labels the sample as real, unedited, dated, and not a promise", () => {
    expect(page).toContain("غير معدّلة");
    expect(page).toContain("ليست وعداً");
    expect(page).toContain("generatedOn");
    expect(SAMPLE_PLAN.generatedOn.length).toBeGreaterThan(0);
  });

  it("says the free short plan is what a visitor gets before signup", () => {
    expect(page).toContain("النسخة المجانية المختصرة");
    expect(SAMPLE_PLAN.disclaimer).toContain("ليست دراسة سوق موثّقة");
  });

  it("keeps the basis tags visible on the published risks", () => {
    const tags = SAMPLE_PLAN.risks.map((r) => r.tag);
    expect(tags).toContain("افتراض");
    expect(tags).toContain("يحتاج تحقق");
  });
});

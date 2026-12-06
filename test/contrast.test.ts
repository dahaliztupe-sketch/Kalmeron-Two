import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";
import {
  APP_BACKGROUND,
  MIN_TEXT_CONTRAST,
  contrastRatio,
  relativeLuminance,
  textClassesIn,
  worstTextContrast,
} from "@/src/lib/a11y/contrast";

/**
 * Readable text in the signed-in shell and the dashboard.
 *
 * The review found the bottom-nav labels at 2.2:1 and 32 dashboard texts under
 * 4.5:1. The nav figure reproduces exactly here (the inactive label was
 * white/25 = 1.96:1, its icon white/28 = 2.21:1), which is why this test uses
 * the same arithmetic rather than a judgement by eye. The 32-text count could
 * not be reproduced without the reviewer's element list; what is guarded here
 * is every text class in the files that render the shell and the dashboard.
 */

const FILES = [
  "components/layout/AppShell.tsx",
  "components/layout/MobileBottomNav.tsx",
  "app/(dashboard)/dashboard/page.tsx",
];

async function dashboardComponents(): Promise<string[]> {
  const dirs = [path.join("src", "components", "dashboard"), path.join("components", "dashboard")];
  const out: string[] = [];
  for (const dir of dirs) {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isFile() && entry.name.endsWith(".tsx")) out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

describe("contrast arithmetic", () => {
  it("matches the known anchors", () => {
    expect(contrastRatio([255, 255, 255], [0, 0, 0])).toBeCloseTo(21, 0);
    expect(contrastRatio([0, 0, 0], [0, 0, 0])).toBeCloseTo(1, 5);
  });

  it("puts pure white far above the minimum on the app background", () => {
    expect(contrastRatio([255, 255, 255], APP_BACKGROUND)).toBeGreaterThan(18);
    expect(relativeLuminance([255, 255, 255])).toBeCloseTo(1, 3);
  });

  it("reproduces the band the review measured for the bottom nav", () => {
    // The review measured the nav at 2.2:1. These are the two classes behind it:
    expect(worstTextContrast("text-white/25")).toBeCloseTo(2.08, 1);
    expect(worstTextContrast("text-white/28")).toBeCloseTo(2.35, 1);
    // And the replacements clear the bar with room:
    expect(worstTextContrast("text-white/65")).toBeGreaterThan(6);
    expect(worstTextContrast("text-white/70")).toBeGreaterThan(6);
  });
});

describe("text in the shell and the dashboard is readable", () => {
  it("no text class in these files falls under 4.5:1", async () => {
    const files = [...FILES, ...(await dashboardComponents())];
    const failures: string[] = [];
    for (const file of files) {
      const source = await fs.readFile(file, "utf8");
      for (const className of textClassesIn(source)) {
        const ratio = worstTextContrast(className);
        if (ratio !== null && ratio < MIN_TEXT_CONTRAST) {
          failures.push(`${file}: ${className} = ${ratio.toFixed(2)}:1`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});

describe("the signed-in shell is not a marketing page", () => {
  it("renders no marketing footer inside the app shell", async () => {
    const shell = await fs.readFile("components/layout/AppShell.tsx", "utf8");
    expect(shell).not.toMatch(/<Footer\b/);
    expect(shell).not.toMatch(/from "\.\/Footer"/);
  });

  it("keeps the footer on the public shell", async () => {
    const publicShell = await fs.readFile("components/layout/PublicShell.tsx", "utf8");
    expect(publicShell).toMatch(/<Footer\b/);
  });
});

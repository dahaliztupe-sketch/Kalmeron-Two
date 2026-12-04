import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";

/**
 * `docs/README.md` says which documents are current and which are history.
 *
 * The index is only worth reading if it is complete: a new top-level document
 * that nobody classified is exactly the one a reader will trust wrongly. This
 * fails when a top-level doc is missing from the index, when the index names a
 * file that does not exist, or when a document is listed as current and later
 * deleted.
 */
const INDEX = "docs/README.md";

async function indexText(): Promise<string> {
  return fs.readFile(INDEX, "utf-8");
}

async function topLevelDocs(): Promise<string[]> {
  const entries = await fs.readdir("docs", { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && e.name.endsWith(".md") && e.name !== "README.md")
    .map((e) => e.name)
    .sort();
}

describe("docs index", () => {
  it("classifies every top-level document", async () => {
    const index = await indexText();
    const unclassified = (await topLevelDocs()).filter((name) => !index.includes(name));
    expect(unclassified, `not mentioned in docs/README.md: ${unclassified.join(", ")}`).toEqual([]);
  });

  it("only names documents that exist", async () => {
    const index = await indexText();
    const named = [...index.matchAll(/`([A-Za-z0-9_.-]+\.md)`/g)].map((m) => m[1]!);
    const missing: string[] = [];
    for (const name of new Set(named)) {
      if (index.includes(`agents/`) && name === "_TEMPLATE.md") continue;
      try {
        await fs.access(`docs/${name}`);
      } catch {
        missing.push(name);
      }
    }
    expect(missing, `named but missing: ${missing.join(", ")}`).toEqual([]);
  });

  it("keeps the current list to files that are actually here", async () => {
    const index = await indexText();
    const currentSection = index.split("## Current")[1]?.split("## Reference")[0] ?? "";
    const rows = [...currentSection.matchAll(/^\| `([^`]+)` \|/gm)].map((m) => m[1]!);
    expect(rows.length).toBeGreaterThan(5);
    for (const row of rows) {
      await expect(fs.access(`docs/${row}`), `${row} is listed as current`).resolves.toBeUndefined();
    }
  });
});

import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * /egypt-calc printed raw translation keys.
 *
 * The page asks for 78 keys under the `EgyptCalc` namespace. 50 of them had
 * never been added to `messages/*.json`, so next-intl rendered the key path
 * itself (`EgyptCalc.form.annualGrossLabel`) in place of a label. This test
 * reads the page's own source and checks every key it uses resolves in both
 * locales, so a page that gains a label and loses its copy fails here instead
 * of on production.
 *
 * The page has one translator (`const t = useTranslations("EgyptCalc")`), which
 * is what makes this scan exact. A file with several translators sharing a
 * variable name would need per-scope analysis, so this stays scoped to this
 * page rather than pretending to cover the app.
 */

const PAGE = path.join("app", "(dashboard)", "egypt-calc", "page.tsx");
const LOCALES = ["ar.json", "en.json"] as const;

type Tree = { [key: string]: string | Tree };

function lookup(tree: Tree, dotted: string): string | undefined {
  let cur: string | Tree | undefined = tree;
  for (const part of dotted.split(".")) {
    if (typeof cur !== "object" || cur === null) return undefined;
    cur = cur[part];
  }
  return typeof cur === "string" ? cur : undefined;
}

function flatten(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out.set(full, value);
    else for (const [k, v] of flatten(value, full)) out.set(k, v);
  }
  return out;
}

async function readMessages(file: string): Promise<Tree> {
  const raw = await fs.readFile(path.join("messages", file), "utf8");
  return JSON.parse(raw) as Tree;
}

async function keysUsedByPage(): Promise<string[]> {
  const source = await fs.readFile(PAGE, "utf8");
  const namespace = source.match(/useTranslations\("([^"]+)"\)/)?.[1];
  expect(namespace, "the page should declare its namespace").toBe("EgyptCalc");
  const keys = new Set<string>();
  for (const match of source.matchAll(/\bt\("([^"]+)"\)/g)) keys.add(match[1]);
  return [...keys].sort();
}

describe("/egypt-calc translation keys", () => {
  it("every key the page uses has Arabic copy", async () => {
    const tree = (await readMessages("ar.json")).EgyptCalc as Tree;
    const missing = (await keysUsedByPage()).filter((k) => !lookup(tree, k));
    expect(missing).toEqual([]);
  });

  it("every key the page uses has English copy", async () => {
    const tree = (await readMessages("en.json")).EgyptCalc as Tree;
    const missing = (await keysUsedByPage()).filter((k) => !lookup(tree, k));
    expect(missing).toEqual([]);
  });

  it("no key resolves to an empty string, which would look like a blank label", async () => {
    for (const file of LOCALES) {
      const tree = (await readMessages(file)).EgyptCalc as Tree;
      for (const key of await keysUsedByPage()) {
        expect(lookup(tree, key)?.trim().length, `${file}: ${key}`).toBeGreaterThan(0);
      }
    }
  });
});

describe("locale files", () => {
  it("hold the same key set, so a label added to one is not missing from the other", async () => {
    const ar = flatten(await readMessages("ar.json"));
    const en = flatten(await readMessages("en.json"));
    expect([...ar.keys()].filter((k) => !en.has(k))).toEqual([]);
    expect([...en.keys()].filter((k) => !ar.has(k))).toEqual([]);
  });

  it("keep the interpolated placeholders the page passes", async () => {
    const ar = (await readMessages("ar.json")).EgyptCalc as Tree;
    expect(lookup(ar, "results.updatedAs")).toContain("{date}");
  });
});

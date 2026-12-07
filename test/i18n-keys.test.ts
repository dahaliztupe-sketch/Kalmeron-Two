import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Every static translation key a component asks for must exist in both locales.
 *
 * /egypt-calc printed 50 raw key paths because the page was rewritten to a new
 * key layout and the locale files were never updated; nothing caught it, because
 * next-intl's fallback is to render the key itself. This is the app-wide version
 * of the guard that PR #484 added for that one page.
 *
 * How it reads the source: translators are declared as
 * `const t = useTranslations("Namespace")`. Keys are only checked between that
 * declaration and the next declaration of the same variable name in the same
 * file, because a file may declare `t` more than once (one per component) under
 * different namespaces. Keys passed as props or built from template strings are
 * not checked; this looks at literals only, which is where the defect was.
 */

const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "test", "scripts", "docs", "public"]);

type Tree = { [key: string]: string | Tree };

async function sourceFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      out.push(...(await sourceFiles(full)));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function has(tree: Tree, dotted: string): boolean {
  let cur: string | Tree | undefined = tree;
  for (const part of dotted.split(".")) {
    if (typeof cur !== "object" || cur === null) return false;
    cur = cur[part];
  }
  return typeof cur === "string" && cur.trim().length > 0;
}

interface Usage {
  file: string;
  namespace: string;
  key: string;
}

async function keyUsages(): Promise<Usage[]> {
  const files = [
    ...(await sourceFiles("app")),
    ...(await sourceFiles("components")),
    ...(await sourceFiles("src")),
  ];
  const declaration = /(?:const|let|var)\s+(\w+)\s*=\s*(?:useTranslations|getTranslations)\(\s*(?:"([^"]+)")?\s*\)/g;
  const usages: Usage[] = [];
  for (const file of files) {
    const source = await fs.readFile(file, "utf8");
    const decls = [...source.matchAll(declaration)].map((m) => ({
      variable: m[1],
      namespace: m[2],
      index: m.index ?? 0,
    }));
    if (decls.length === 0) continue;
    for (let i = 0; i < decls.length; i += 1) {
      const { variable, namespace, index } = decls[i];
      if (!namespace) continue;
      let end = source.length;
      for (let j = i + 1; j < decls.length; j += 1) {
        if (decls[j].variable === variable) {
          end = decls[j].index;
          break;
        }
      }
      const window = source.slice(index, end);
      const call = new RegExp(`(?:\\b${variable}\\(|\\.rich\\(|\\.markup\\()(?:"|')([A-Za-z0-9_.\\-]+)(?:"|')`, "g");
      for (const match of window.matchAll(call)) {
        usages.push({ file, namespace, key: match[1] });
      }
    }
  }
  return usages;
}

describe("translation keys used by components", () => {
  it("resolve in Arabic", async () => {
    const ar = JSON.parse(await fs.readFile(path.join("messages", "ar.json"), "utf8")) as Tree;
    const missing = (await keyUsages())
      .filter((u) => !has(ar, `${u.namespace}.${u.key}`))
      .map((u) => `${u.file}: ${u.namespace}.${u.key}`);
    expect([...new Set(missing)]).toEqual([]);
  });

  it("resolve in English", async () => {
    const en = JSON.parse(await fs.readFile(path.join("messages", "en.json"), "utf8")) as Tree;
    const missing = (await keyUsages())
      .filter((u) => !has(en, `${u.namespace}.${u.key}`))
      .map((u) => `${u.file}: ${u.namespace}.${u.key}`);
    expect([...new Set(missing)]).toEqual([]);
  });

  it("actually finds the usages, so a broken scan cannot pass by finding nothing", async () => {
    const usages = await keyUsages();
    expect(usages.length).toBeGreaterThan(50);
    expect(new Set(usages.map((u) => u.namespace)).size).toBeGreaterThan(3);
  });
});

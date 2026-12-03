#!/usr/bin/env node
/**
 * One-command rename of the product name in user-visible text.
 *
 *   node scripts/rename-brand.mjs --ar "الاسم" --en "Name"            (dry run, lists changes)
 *   node scripts/rename-brand.mjs --ar "الاسم" --en "Name" --write    (applies)
 *
 * Replaces the Arabic name (كلميرون) and the Latin name (Kalmeron, Kalmeron AI
 * handled as Kalmeron) in app/, components/, src/, messages/, public/*.json.
 * It leaves identifiers alone: anything glued to letters, digits, "-", "_", "/",
 * "." or "@" (for example kalmeron-two.vercel.app, kalmeron_token, @kalmeron/x,
 * localStorage keys) is NOT replaced. Review `git diff` after --write; the
 * domain, GitHub repo name and logo files are separate decisions.
 * With --write it also updates src/lib/brand.ts. Update the tagline there by hand.
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const get = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const ar = get("--ar");
const en = get("--en");
const write = args.includes("--write");
if (!ar && !en) {
  console.error('usage: node scripts/rename-brand.mjs --ar "الاسم" --en "Name" [--write]');
  process.exit(1);
}

const ROOTS = ["app", "components", "src", "messages", "contexts", "i18n", "emails", "public"];
const EXT = new Set([".ts", ".tsx", ".js", ".mjs", ".json", ".md", ".txt", ".svg"]);
const SKIP = new Set(["node_modules", ".next", ".git", "archive"]);
// Latin name not glued to identifier characters.
const EN_RE = /(?<![A-Za-z0-9_\-\/.@])Kalmeron(?![A-Za-z0-9_\-])/g;
const AR_RE = /كلميرون/g;

let files = 0;
let hits = 0;
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (EXT.has(path.extname(e.name)) && !p.endsWith("src/lib/brand.ts")) scan(p);
  }
}
function scan(p) {
  const s = fs.readFileSync(p, "utf8");
  let n = 0;
  let out = s;
  if (ar) out = out.replace(AR_RE, () => (n++, ar));
  if (en) out = out.replace(EN_RE, () => (n++, en));
  if (n) {
    files++;
    hits += n;
    console.log(`${String(n).padStart(4)}  ${p}`);
    if (write) fs.writeFileSync(p, out);
  }
}
for (const r of ROOTS) if (fs.existsSync(r)) walk(r);
if (write) {
  const bp = "src/lib/brand.ts";
  let b = fs.readFileSync(bp, "utf8");
  if (en) b = b.replace(/name: "[^"]*",/, `name: "${en}",`).replace(/orgName: "[^"]*",/, `orgName: "${en}",`);
  if (ar) b = b.replace(/nameAr: "[^"]*",/, `nameAr: "${ar}",`);
  fs.writeFileSync(bp, b);
  console.log("Updated src/lib/brand.ts");
}
console.log(`\n${write ? "Changed" : "Would change"} ${hits} occurrences in ${files} files.`);
if (!write) console.log("Dry run. Add --write to apply.");

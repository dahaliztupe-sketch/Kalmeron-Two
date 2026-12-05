import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Withdrawn claims.
 *
 * Each of these was on the site at some point and was removed because it
 * promised something the product does not do: a permanent free tier, no card
 * while prices are unset, seven departments, a fixed agent count that has since
 * changed. The product is one "validate your idea" path plus experimental
 * roles, and /pricing says so.
 *
 * The scan strips comments first, so an explanation of what was removed is
 * still allowed to name it.
 */

const BANNED = [
  "مجاني للأبد",
  "بدون بطاقة",
  "سبعة أقسام",
  "٧ أقسام",
  "57 مساعداً",
  "٥٧ مساعداً",
  "free forever",
  "no credit card",
  "seven departments",
  "57 agents",
];

const ROOTS = ["app", "components", "src", "messages"];
const SKIP_DIRS = new Set([
  ".next",
  "node_modules",
  ".git",
  "coverage",
  "playwright-report",
  "test-results",
]);
const EXT = /\.(tsx?|jsx?|json)$/;

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (EXT.test(entry.name)) out.push(full);
  }
  return out;
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
}

describe("withdrawn claims stay out of user-facing copy", () => {
  it("no source string promises what the product does not do", () => {
    const files = ROOTS.flatMap((root) => walk(root));
    const offenders: string[] = [];
    for (const file of files) {
      const raw = fs.readFileSync(file, "utf8");
      const text = file.endsWith(".json") ? raw : stripComments(raw);
      const lower = text.toLowerCase();
      for (const phrase of BANNED) {
        const needle = phrase.toLowerCase();
        if (!lower.includes(needle)) continue;
        const index = lower.indexOf(needle);
        const line = text.slice(0, index).split("\n").length;
        offenders.push(`${file}:${line} -> ${phrase}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("pricing page states the experimental status", () => {
    const source = fs.readFileSync("app/pricing/_page-client.tsx", "utf8");
    expect(source).toMatch(/تجريبي/);
  });

  it("the DPIA states the provider tier rule instead of a training flag that does not exist", () => {
    const dpia = fs.readFileSync("docs/dpia/legal-guide.md", "utf8");
    expect(dpia).not.toMatch(/excludeFromTraining/);
    expect(dpia).toMatch(/unpaid/i);
    expect(dpia).toMatch(/paid/i);
  });

  it("offers no second-factor switch it cannot honour", () => {
    // The security tab used to show a 2FA toggle that only set local state and
    // toasted "2FA enabled"; /trust claimed TOTP for admin roles. Neither exists.
    const settings = fs.readFileSync("app/(dashboard)/settings/page.tsx", "utf8");
    expect(settings).not.toMatch(/تم تفعيل المصادقة الثنائية/);
    expect(settings).toMatch(/غير متاحة بعد/);
    const trust = fs.readFileSync("app/trust/page.tsx", "utf8");
    expect(trust).not.toMatch(/TOTP لأدوار المسؤولين/);
    expect(trust).toMatch(/لا توجد مصادقة ثانية/);
  });

  it("the cookie banner does not offer a choice that changes nothing", () => {
    // Nothing in the app reads the stored consent value and the site sets no
    // analytics cookies, so "accept all" vs "essential only" was theatre.
    const banner = fs.readFileSync("components/cookie-banner.tsx", "utf8");
    expect(banner).not.toMatch(/أوافق على الكل/);
    expect(banner).not.toMatch(/الضروري فقط/);
    expect(banner).toMatch(/كوكيز ضرورية فقط/);
    expect(banner).toMatch(/لا توجد كوكيز/);
  });

  it("the notification toggles say nothing reads them yet", () => {
    // notificationPrefs is stored and returned, but no sender consults it.
    const settings = fs.readFileSync("app/(dashboard)/settings/page.tsx", "utf8");
    expect(settings).toMatch(/مفيش كود بيقرأ التفضيلات/);
  });
});

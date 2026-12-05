/**
 * The home page may not promise a deletion the product does not perform.
 *
 * `POST /api/account/delete` performs full deletion: it wipes the saved data
 * through the shared executor in src/lib/account/delete-account.ts and then
 * deletes the Firebase Auth account. The trust badge reads "data", not
 * "account", which stays true: the badge talks about what the visitor controls,
 * and account deletion is a real, irreversible step behind a confirm dialog.
 *
 * This test keeps the two in step: the account route must really delete, and
 * the data route must really wipe.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

describe("deletion claims", () => {
  it("does not tell the home page that the account is deleted on request", () => {
    for (const file of ["messages/ar.json", "messages/en.json"]) {
      const messages = JSON.parse(read(file));
      const badge: string = messages.Landing.trustBadges.lawCompliant;
      expect(badge, file).not.toMatch(/حذف الحساب|delete your account/i);
      // The account route only records a request, so the badge talks about data.
      expect(badge, file).toMatch(/بيانات|data/i);
    }
  });

  it("makes the account route actually delete, not just record a request", () => {
    const route = read("app/api/account/delete/route.ts");
    expect(route).toContain("deleteAccountFully");
    expect(route).not.toContain("طلب الحذف فقط");
    const executor = read("src/lib/account/delete-account.ts");
    expect(executor).toContain("adminAuth.deleteUser");
  });

  it("the settings button says data, not account, because it calls the data route", () => {
    // app/(dashboard)/settings calls /api/user/delete, which keeps the login. A label
    // promising account deletion there would be a lie in the other direction.
    const page = read("app/(dashboard)/settings/page.tsx");
    expect(page).toContain('fetch("/api/user/delete"');
    expect(page).toMatch(/حذف بياناتي/);
    expect(page).not.toMatch(/حذف الحساب نهائي/);
  });

  it("still deletes saved data for real", () => {
    // The badge leans on this: if the shared wipe ever stops deleting, the
    // badge becomes a lie in the other direction.
    const route = read("app/api/user/delete/route.ts");
    expect(route).toContain("deleteUserData");
    const executor = read("src/lib/account/delete-account.ts");
    expect(executor).toMatch(/USER_FIELD_COLLECTIONS|USER_DOC_COLLECTIONS/);
    expect(executor).toMatch(/\.delete\(\)|recursiveDelete/);
  });

  it("the privacy page points at the buttons that exist and claims no retention window", () => {
    // /profile has no delete button, and nothing purges records on a schedule,
    // so the page may not send people there or promise a 90-day cap.
    const page = read("app/privacy/page.tsx");
    expect(page).toContain("/settings/privacy");
    expect(page).not.toContain('href="/profile"');
    expect(page).not.toMatch(/90\s*يوماً|90 يوما/);
    expect(page).toMatch(/سجل الموافقات/);
  });
});

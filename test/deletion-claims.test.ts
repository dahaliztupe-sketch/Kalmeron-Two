/**
 * The home page may not promise a deletion the product does not perform.
 *
 * `POST /api/account/delete` records a request and schedules nothing; the
 * privacy page says so. The trust badge used to read "تصدير وحذف ذاتي", which a
 * reader takes as "I can delete my account myself". Data export and data
 * deletion are both real and self-serve (`/api/user/delete`), so the badge now
 * talks about data, not the account.
 *
 * This test keeps the two in step: if account deletion ever becomes automatic,
 * the route stops saying "request only" and the badge may say more.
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

  it("keeps the account route honest about what it does", () => {
    const route = read("app/api/account/delete/route.ts");
    const automatic = /adminAuth\.deleteUser|deleteUser\(/.test(route);
    if (!automatic) {
      expect(route).toContain("طلب الحذف فقط");
    }
  });

  it("still deletes saved data for real", () => {
    // The badge leans on this: if /api/user/delete ever stops deleting, the
    // badge becomes a lie in the other direction.
    const route = read("app/api/user/delete/route.ts");
    expect(route).toMatch(/USER_FIELD_COLLECTIONS|USER_DOC_COLLECTIONS/);
    expect(route).toMatch(/\.delete\(\)|batch|commit/);
  });
});

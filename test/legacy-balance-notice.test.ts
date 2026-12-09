import { describe, it, expect } from "vitest";
import { legacyBalanceNotice } from "@/src/lib/billing/wallet-credits";

/**
 * `/api/user/credits` يحمل `legacy: true` حين يتجاوز المخزَّن حدّ الخطة فيُقصّ
 * المعروض. صفحة الاستخدام كانت تُسقط الحقل، فيرى صاحب المحفظة القديمة رقماً
 * ثابتاً بلا سبب مكتوب. هذا السطر هو السبب.
 */
describe("legacyBalanceNotice", () => {
  it("is silent unless the server says the number was clamped", () => {
    expect(legacyBalanceNotice(false)).toBeNull();
    expect(legacyBalanceNotice(undefined)).toBeNull();
    expect(legacyBalanceNotice(null)).toBeNull();
    expect(legacyBalanceNotice("true")).toBeNull();
  });

  it("explains a clamped balance without claiming usage", () => {
    const notice = legacyBalanceNotice(true);
    expect(notice).toBeTruthy();
    expect(notice).toContain("مقصوص");
    expect(notice).toContain("لا يعني ذلك أنك استهلكت الفرق");
  });
});

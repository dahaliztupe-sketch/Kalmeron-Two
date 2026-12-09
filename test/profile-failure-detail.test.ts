import { describe, it, expect } from "vitest";
import { lastProfileFailureDetail, type ProfileReadEvent } from "@/src/lib/auth/profile-read";

/**
 * شاشة الخطأ كانت تقول "غالباً اتصال لحظي" بلا رقم. فشلان حقيقيان في الإنتاج
 * (2026-12-09) لم يُعرَف سببهما لأن الشاشة لم تحمل رمزاً. هذا السطر يجعل
 * الحادثة التالية قابلة للقراءة من لقطة شاشة.
 */
describe("lastProfileFailureDetail", () => {
  it("returns null when nothing failed", () => {
    const ok: ProfileReadEvent[] = [
      { type: "auth_state", signedIn: true },
      { type: "read_ok", attempt: 1, ms: 250, source: "initial" },
    ];
    expect(lastProfileFailureDetail(ok)).toBeNull();
  });

  it("reports the newest failure, not the oldest", () => {
    const events: ProfileReadEvent[] = [
      { type: "read_failed", attempt: 1, code: "unavailable", ms: 10_000 },
      { type: "read_ok", attempt: 1, ms: 240 },
      { type: "read_failed", attempt: 2, code: "deadline-exceeded", ms: 10_001 },
    ];
    expect(lastProfileFailureDetail(events)).toBe("deadline-exceeded · 10001 ms · attempt 2");
  });

  it("keeps partial facts rather than dropping the line", () => {
    expect(lastProfileFailureDetail([{ type: "read_failed", code: "internal" }])).toBe("internal");
    expect(lastProfileFailureDetail([{ type: "read_failed", ms: 9_999 }])).toBe("9999 ms");
  });

  it("returns null for a failure with no usable facts", () => {
    expect(lastProfileFailureDetail([{ type: "read_failed" }])).toBeNull();
  });
});

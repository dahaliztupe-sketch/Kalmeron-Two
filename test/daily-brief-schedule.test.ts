import { describe, it, expect } from "vitest";
import { shouldSendNow, hourInZone, localDateKey } from "@/src/lib/daily-brief/schedule";

const at = (iso: string) => new Date(iso);

describe("daily brief schedule", () => {
  it("matches the user's chosen hour in their own timezone", () => {
    // 08:00 in Cairo (UTC+2 in December) is 06:00 UTC.
    const now = at("2026-12-04T06:10:00Z");
    expect(shouldSendNow({ sendAtHour: 8, timezone: "Africa/Cairo" }, now)).toBe(true);
    expect(shouldSendNow({ sendAtHour: 9, timezone: "Africa/Cairo" }, now)).toBe(false);
    // Same instant, different zone: 09:10 in Riyadh.
    expect(shouldSendNow({ sendAtHour: 9, timezone: "Asia/Riyadh" }, now)).toBe(true);
  });

  it("does not send when no hour was chosen", () => {
    const now = at("2026-12-04T06:10:00Z");
    expect(shouldSendNow({}, now)).toBe(false);
    expect(shouldSendNow({ sendAtHour: null, timezone: "Africa/Cairo" }, now)).toBe(false);
    expect(shouldSendNow({ sendAtHour: 24, timezone: "Africa/Cairo" }, now)).toBe(false);
    expect(shouldSendNow({ sendAtHour: 7.5, timezone: "Africa/Cairo" }, now)).toBe(false);
  });

  it("falls back to Cairo when the timezone is unusable", () => {
    const now = at("2026-12-04T06:10:00Z");
    expect(hourInZone("Not/AZone", now)).toBeNull();
    expect(shouldSendNow({ sendAtHour: 8, timezone: "Not/AZone" }, now)).toBe(true);
  });

  it("keys the day by the user's local date, not UTC", () => {
    // 23:30 UTC on the 3rd is already the 4th in Cairo.
    const now = at("2026-12-03T23:30:00Z");
    expect(localDateKey("Africa/Cairo", now)).toBe("2026-12-04");
    expect(localDateKey("UTC", now)).toBe("2026-12-03");
  });
});

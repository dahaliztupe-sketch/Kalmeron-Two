/**
 * When a user's daily brief is due.
 *
 * The delivery settings let a founder pick an hour in their own timezone. A
 * cron that runs once a day cannot honour 24 different hours, so the cron runs
 * hourly and asks this function whether this user's hour has arrived. Keeping
 * the decision here makes it testable without Firestore or a clock.
 */
export interface BriefSchedulePrefs {
  sendAtHour?: number | null;
  timezone?: string | null;
}

const FALLBACK_TZ = "Africa/Cairo";

/** The hour of the day in a given IANA timezone, or null if the zone is unusable. */
export function hourInZone(timezone: string | null | undefined, now: Date): number | null {
  const zone = (timezone ?? "").trim() || FALLBACK_TZ;
  try {
    const formatted = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      hour12: false,
    }).format(now);
    const hour = Number.parseInt(formatted, 10);
    return Number.isFinite(hour) ? hour % 24 : null;
  } catch {
    return null;
  }
}

/**
 * True when the brief should go out in this run.
 *
 * An unset or invalid hour never matches, so a user who has not chosen a time
 * is not sent a brief at an hour nobody picked. A bad timezone falls back to
 * Cairo rather than silently skipping the user forever.
 */
export function shouldSendNow(prefs: BriefSchedulePrefs, now: Date): boolean {
  const wanted = prefs.sendAtHour;
  if (typeof wanted !== "number" || !Number.isInteger(wanted) || wanted < 0 || wanted > 23) {
    return false;
  }
  const actual = hourInZone(prefs.timezone, now) ?? hourInZone(FALLBACK_TZ, now);
  return actual === wanted;
}

/** The user's calendar date (YYYY-MM-DD) in their timezone, used for idempotency. */
export function localDateKey(timezone: string | null | undefined, now: Date): string {
  const zone = (timezone ?? "").trim() || FALLBACK_TZ;
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

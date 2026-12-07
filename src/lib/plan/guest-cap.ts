/**
 * Global daily cap for anonymous plan generations, to bound model spend.
 * Counter lives in Firestore (Admin SDK only) so it works across serverless
 * instances. Fails CLOSED: if the counter cannot be read, guests are refused.
 */
import { adminDb } from "@/src/lib/firebase-admin";

export const GUEST_DAILY_CAP = Number(process.env.GUEST_PLAN_DAILY_CAP) > 0 ? Number(process.env.GUEST_PLAN_DAILY_CAP) : 100;

export const GUEST_ROLE_DAILY_CAP = Number(process.env.GUEST_ROLE_DAILY_CAP) > 0 ? Number(process.env.GUEST_ROLE_DAILY_CAP) : 40;

/**
 * Guest chat turns for the whole project, per day.
 *
 * Chat had no daily bound at all: only the in-memory per-IP limiter, which a
 * restart forgets and a fresh address resets. Guest turns are paid for by the
 * same shared project budget every signed-in user depends on, so they get the
 * same treatment as the other two anonymous surfaces. 100 is deliberately the
 * same order as the plans cap and far below the project's own daily request
 * ceiling, so a guest flood cannot eat the day.
 */
export const GUEST_CHAT_DAILY_CAP = Number(process.env.GUEST_CHAT_DAILY_CAP) > 0 ? Number(process.env.GUEST_CHAT_DAILY_CAP) : 100;

export type GuestKind = "plans" | "roles" | "chats";
const CAPS: Record<GuestKind, number> = {
  plans: GUEST_DAILY_CAP,
  roles: GUEST_ROLE_DAILY_CAP,
  chats: GUEST_CHAT_DAILY_CAP,
};

/** What a guest is told when the shared daily allowance for that surface is gone. */
export const GUEST_CAP_MESSAGES: Record<GuestKind, string> = {
  plans: "Daily free limit reached. Sign in to continue.",
  roles: "Daily free limit reached. Sign in to continue.",
  chats: "بلغت المحادثات المجانية حدّها اليومي. سجّل الدخول لمتابعة المحادثة.",
};

export function guestCapFor(kind: GuestKind): number {
  return CAPS[kind];
}

export function dayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export async function consumeGuestQuota(now = new Date(), kind: GuestKind = "plans"): Promise<boolean> {
  try {
    const ref = adminDb.collection("usage_caps").doc(`guest_${kind}_${dayKey(now)}`);
    return await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const used = (snap.exists ? (snap.data()?.count as number) : 0) ?? 0;
      if (used >= CAPS[kind]) return false;
      tx.set(ref, { count: used + 1, updatedAt: Date.now() }, { merge: true });
      return true;
    });
  } catch {
    return false;
  }
}

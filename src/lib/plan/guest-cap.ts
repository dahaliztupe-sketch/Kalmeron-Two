/**
 * Global daily cap for anonymous plan generations, to bound model spend.
 * Counter lives in Firestore (Admin SDK only) so it works across serverless
 * instances. Fails CLOSED: if the counter cannot be read, guests are refused.
 */
import { createHash } from "node:crypto";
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

/**
 * Council sessions for the whole project, per day.
 *
 * /api/council/stream ran up to eight model calls per request with no guest cap
 * at all, so an anonymous caller could spend the day's shared budget through the
 * one surface that costs the most per request. The number is deliberately small:
 * one council request is several model calls.
 */
export const GUEST_COUNCIL_DAILY_CAP = Number(process.env.GUEST_COUNCIL_DAILY_CAP) > 0 ? Number(process.env.GUEST_COUNCIL_DAILY_CAP) : 40;

/**
 * A second key beside the global ceiling: one document per identity per day.
 *
 * The global ceiling bounds the day's spend but not who spends it. One visitor
 * reloading the demo can use the whole allowance and lock every other guest out
 * until midnight. These caps are a fraction of the global ones, so a single
 * identity cannot do that and still leaves room for everyone else. The global
 * ceiling stays exactly where it was; this only sits in front of it.
 *
 * The identity an anonymous visitor has is an IP address, which is weak in both
 * directions: Egyptian mobile carriers put many people behind one address, so
 * strangers share a key, and anyone determined can change address, so the key
 * does not stop deliberate abuse. It bounds the accidental case, which is the
 * realistic one for a demo; the global ceiling bounds the rest.
 */
export const GUEST_PLAN_IDENTITY_CAP = identityCap("GUEST_PLAN_IDENTITY_CAP", 10);
export const GUEST_ROLE_IDENTITY_CAP = identityCap("GUEST_ROLE_IDENTITY_CAP", 4);
export const GUEST_CHAT_IDENTITY_CAP = identityCap("GUEST_CHAT_IDENTITY_CAP", 20);
export const GUEST_COUNCIL_IDENTITY_CAP = identityCap("GUEST_COUNCIL_IDENTITY_CAP", 4);

function identityCap(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  return raw > 0 ? raw : fallback;
}

/** A stable, non-reversible-enough key for an anonymous caller, or null. */
export function guestIdentity(req: { headers: { get(name: string): string | null } }): string | null {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "";
  if (!ip) return null;
  // The salt matters: an unsalted hash of an IPv4 address is a short lookup away
  // from the address itself. Set GUEST_IDENTITY_SALT in the environment.
  const salt = process.env.GUEST_IDENTITY_SALT || "kalmeron-guest-identity";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 16);
}

export type GuestKind = "plans" | "roles" | "chats" | "councils";
const CAPS: Record<GuestKind, number> = {
  plans: GUEST_DAILY_CAP,
  roles: GUEST_ROLE_DAILY_CAP,
  chats: GUEST_CHAT_DAILY_CAP,
  councils: GUEST_COUNCIL_DAILY_CAP,
};

const IDENTITY_CAPS: Record<GuestKind, number> = {
  plans: GUEST_PLAN_IDENTITY_CAP,
  roles: GUEST_ROLE_IDENTITY_CAP,
  chats: GUEST_CHAT_IDENTITY_CAP,
  councils: GUEST_COUNCIL_IDENTITY_CAP,
};

/** What a guest is told when the shared daily allowance for that surface is gone. */
export const GUEST_CAP_MESSAGES: Record<GuestKind, string> = {
  plans: "بلغت الخطط المجانية حدّها اليومي المشترك. سجّل الدخول للمتابعة الآن، أو عد بعد منتصف الليل بتوقيت القاهرة.",
  roles: "بلغت جلسات الأدوار المجانية حدّها اليومي المشترك. سجّل الدخول للمتابعة الآن، أو عد بعد منتصف الليل بتوقيت القاهرة.",
  chats: "بلغت المحادثات المجانية حدّها اليومي المشترك. سجّل الدخول لمتابعة المحادثة الآن، أو عد بعد منتصف الليل بتوقيت القاهرة.",
  councils: "بلغ المجلس المجاني حدّه اليومي المشترك. سجّل الدخول لمتابعة الجلسة الآن، أو عد بعد منتصف الليل بتوقيت القاهرة.",
};

export function guestCapFor(kind: GuestKind): number {
  return CAPS[kind];
}

export function dayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export async function consumeGuestQuota(
  now = new Date(),
  kind: GuestKind = "plans",
  identity: string | null = null,
): Promise<boolean> {
  try {
    const day = dayKey(now);
    const ref = adminDb.collection("usage_caps").doc(`guest_${kind}_${day}`);
    const identityRef = identity ? adminDb.collection("usage_caps").doc(`guest_${kind}_${day}_${identity}`) : null;
    return await adminDb.runTransaction(async (tx) => {
      // Both reads come before any write: Firestore transactions require it, and
      // it also means a refused identity never bumps the shared counter.
      const snap = await tx.get(ref);
      const used = (snap.exists ? (snap.data()?.count as number) : 0) ?? 0;
      if (used >= CAPS[kind]) return false;
      if (identityRef) {
        const identitySnap = await tx.get(identityRef);
        const identityUsed = (identitySnap.exists ? (identitySnap.data()?.count as number) : 0) ?? 0;
        if (identityUsed >= IDENTITY_CAPS[kind]) return false;
        tx.set(identityRef, { count: identityUsed + 1, updatedAt: Date.now() }, { merge: true });
      }
      tx.set(ref, { count: used + 1, updatedAt: Date.now() }, { merge: true });
      return true;
    });
  } catch {
    return false;
  }
}

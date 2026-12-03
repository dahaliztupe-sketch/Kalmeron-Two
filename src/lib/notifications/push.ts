/**
 * Send a browser push to every active device token a user has.
 *
 * The pieces were all here and nothing connected them: `src/lib/fcm.ts` gets a
 * device token, `/api/notifications/subscribe` stores it, and the settings page
 * lets a user switch push on. No code ever sent a push, so the switch promised
 * something the product did not do. This is the sender, used by the code that
 * creates in-app notifications.
 */
import { getMessaging } from "firebase-admin/messaging";
import { adminApp, adminDb } from "@/src/lib/firebase-admin";

export interface PushPayload {
  title: string;
  body?: string;
  /** Where the notification click should land. */
  url?: string;
  icon?: string;
}

export interface PushResult {
  ok: boolean;
  sent: number;
  failed: number;
  /** Tokens the provider says are dead; they get deactivated. */
  stale: number;
  reason?: string;
}

/** FCM error codes that mean "this token will never work again". */
const DEAD_TOKEN_CODES = ["invalid-registration", "not-registered", "invalid-argument"];

/**
 * Which responses point at a token that should be deactivated.
 *
 * Pure and separate so the rule can be tested without Firebase: a transient
 * failure (quota, unavailable) must not deactivate a healthy device.
 */
export function staleTokenIndexes(codes: Array<string | undefined>): number[] {
  const out: number[] = [];
  codes.forEach((code, i) => {
    const c = (code ?? "").toLowerCase();
    if (DEAD_TOKEN_CODES.some((dead) => c.includes(dead))) out.push(i);
  });
  return out;
}

export async function sendPushToUser(uid: string, payload: PushPayload): Promise<PushResult> {
  const tokensSnap = await adminDb
    .collection("users")
    .doc(uid)
    .collection("fcm_tokens")
    .where("active", "==", true)
    .limit(10)
    .get()
    .catch(() => null);

  if (!tokensSnap || tokensSnap.empty) {
    return { ok: true, sent: 0, failed: 0, stale: 0, reason: "no_tokens" };
  }

  const tokens = tokensSnap.docs.map((d) => d.data().token as string).filter(Boolean);
  if (tokens.length === 0) {
    return { ok: true, sent: 0, failed: 0, stale: 0, reason: "no_tokens" };
  }

  const result = await getMessaging(adminApp()).sendEachForMulticast({
    tokens,
    notification: { title: payload.title, body: payload.body ?? "" },
    webpush: {
      fcmOptions: { link: payload.url ?? "/dashboard" },
      notification: {
        icon: payload.icon ?? "/brand/kalmeron-mark.svg",
        badge: "/brand/kalmeron-mark.svg",
        dir: "rtl",
        requireInteraction: false,
      },
    },
    data: payload.url ? { url: payload.url } : {},
  });

  const staleIdx = staleTokenIndexes(result.responses.map((r) => r.error?.code));
  if (staleIdx.length > 0) {
    const batch = adminDb.batch();
    for (const i of staleIdx) {
      const token = tokens[i];
      if (!token) continue;
      batch.update(
        adminDb.collection("users").doc(uid).collection("fcm_tokens").doc(token.slice(-20)),
        { active: false },
      );
    }
    await batch.commit().catch(() => null);
  }

  return {
    ok: true,
    sent: result.successCount,
    failed: result.failureCount,
    stale: staleIdx.length,
  };
}

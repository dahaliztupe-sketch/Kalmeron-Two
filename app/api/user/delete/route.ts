import { NextRequest, NextResponse } from "next/server";
import { adminAuth } from "@/src/lib/firebase-admin";
import { deleteUserData, USER_FIELD_COLLECTIONS, USER_DOC_COLLECTIONS } from "@/src/lib/account/delete-account";
import { rateLimit, rateLimitResponse } from "@/src/lib/security/rate-limit";

export const runtime = "nodejs";
export { USER_FIELD_COLLECTIONS, USER_DOC_COLLECTIONS };

/**
 * Right to erasure for the signed-in user's SAVED DATA. Uses the Admin SDK (the earlier
 * version used the browser SDK on the server, which Firestore rules deny, so it could
 * not work). The actual wipe lives in src/lib/account/delete-account.ts and is shared
 * with /api/account/delete, which additionally removes the Firebase Auth account.
 *
 * Does NOT delete: the Firebase Auth account itself, the append-only consent ledger and
 * audit logs (kept as legal/security records), or backups. If any collection still has
 * documents after the page limit, `complete` is false and the user can call again.
 *
 * SECURITY: only the uid from a verified ID token is ever used.
 */
export async function POST(req: NextRequest) {
  const rl = rateLimit(req, { limit: 3, windowMs: 60_000 });
  if (!rl.success) return rateLimitResponse();

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let userId: string;
  try {
    userId = (await adminAuth.verifyIdToken(authHeader.slice(7).trim())).uid;
  } catch {
    return NextResponse.json({ error: "Invalid token" }, { status: 401 });
  }

  try {
    const { complete } = await deleteUserData(userId);
    return NextResponse.json({
      success: true,
      complete,
      message: complete
        ? "حُذفت بياناتك المحفوظة (الملف الشخصي والخطط ومساحة العمل وغيرها). حساب الدخول نفسه وسجل الموافقات وسجلات الأمان والنسخ الاحتياطية لا تُحذف بهذا الإجراء."
        : "حُذف جزء من بياناتك. أعد الطلب لحذف الباقي.",
    });
  } catch (error: unknown) {
    const { logger } = await import("@/src/lib/logger");
    logger.error({ err: error, userId }, "User Deletion Error");
    return NextResponse.json({ error: "حدث خطأ أثناء حذف البيانات" }, { status: 500 });
  }
}

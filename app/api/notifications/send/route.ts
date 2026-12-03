import { NextRequest, NextResponse } from "next/server";
import { adminAuth } from "@/src/lib/firebase-admin";
import { sendPushToUser } from "@/src/lib/notifications/push";
import { toErrorMessage } from "@/src/lib/errors/to-message";
import { rateLimit, rateLimitResponse } from "@/src/lib/security/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  // Push-notification fan-out is a spam vector — keep cap tight per IP/user.
  const rl = rateLimit(req, { limit: 30, windowMs: 60_000 });
  if (!rl.success) return rateLimitResponse();

  try {
    // 1) Authenticate FIRST. Previously a missing Authorization header
    //    bypassed the auth check entirely, letting any anonymous caller
    //    push a notification to any uid. We now require a valid token
    //    before reading the body.
    const authHeader = req.headers.get("authorization") ?? "";
    const idToken = authHeader.replace("Bearer ", "").trim();
    if (!idToken) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const decoded = await adminAuth.verifyIdToken(idToken).catch(() => null);
    if (!decoded?.uid) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    // 2) Parse + validate input into local, narrowed values. Never use
    //    raw user-controlled fields for security decisions.
    const raw = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const targetUid = typeof raw.targetUid === "string" ? raw.targetUid.trim() : "";
    const title = typeof raw.title === "string" ? raw.title.trim() : "";
    const msgBody = typeof raw.body === "string" ? raw.body : "";
    const url = typeof raw.url === "string" ? raw.url : undefined;
    const icon = typeof raw.icon === "string" ? raw.icon : undefined;

    if (!targetUid || !title) {
      return NextResponse.json({ error: "targetUid and title required" }, { status: 400 });
    }

    // 3) Enforce ownership/admin AFTER auth + input validation.
    if (decoded.uid !== targetUid && !(decoded as { admin?: boolean }).admin) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }

    // The sending itself lives in src/lib/notifications/push.ts so the cron
    // that creates in-app notifications uses exactly this code path. The auth
    // and ownership checks above stay here: they are the route's job.
    const result = await sendPushToUser(targetUid, {
      title,
      body: msgBody,
      url,
      icon,
    });

    if (result.reason === "no_tokens") {
      return NextResponse.json({ ok: true, sent: 0, message: "no tokens" });
    }

    return NextResponse.json({ ok: true, sent: result.sent, failed: result.failed, stale: result.stale });
  } catch (e: unknown) {
    const { logger } = await import('@/src/lib/logger');
    logger.error({ event: 'fcm_send_failed', error: e instanceof Error ? e.message : String(e) });
    return NextResponse.json({ error: toErrorMessage(e) }, { status: 500 });
  }
}

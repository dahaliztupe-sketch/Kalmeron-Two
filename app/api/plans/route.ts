import { NextRequest, NextResponse } from "next/server";
import { adminAuth } from "@/src/lib/firebase-admin";
import { rateLimit, rateLimitResponse } from "@/src/lib/security/rate-limit";
import { ValidatedPlanSchema } from "@/src/lib/plan/validated-plan";
import { listPlans, savePlan } from "@/src/lib/plan/store";
import { trackEventAsync } from "@/src/lib/analytics/track";
import { SITE_URL } from "@/src/lib/site";

export const runtime = "nodejs";

/** POST /api/plans — save a validated plan for the signed-in user and return its unlisted share link. */
export async function POST(req: NextRequest) {
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) {
    return NextResponse.json({ error: "auth_required" }, { status: 401 });
  }
  let uid: string;
  try {
    uid = (await adminAuth.verifyIdToken(auth.slice(7).trim())).uid;
  } catch {
    return NextResponse.json({ error: "auth_required" }, { status: 401 });
  }
  const rl = rateLimit(req, { limit: 10, windowMs: 60_000, userId: uid, scope: "user" });
  if (!rl.success) return rateLimitResponse();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const parsed = ValidatedPlanSchema.safeParse((body as { plan?: unknown })?.plan);
  if (!parsed.success) return NextResponse.json({ error: "invalid_plan" }, { status: 400 });

  const saved = await savePlan(uid, parsed.data);
  if ("error" in saved) return NextResponse.json({ error: "limit_reached" }, { status: 409 });
  trackEventAsync({ event: "plan_saved", userId: uid });
  return NextResponse.json({ id: saved.id, url: `${SITE_URL}/p/${saved.id}` }, { status: 201 });
}

/** GET /api/plans — the signed-in user's saved plans, so a lost share link is not a lost plan. */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) {
    return NextResponse.json({ error: "auth_required" }, { status: 401 });
  }
  let uid: string;
  try {
    uid = (await adminAuth.verifyIdToken(auth.slice(7).trim())).uid;
  } catch {
    return NextResponse.json({ error: "auth_required" }, { status: 401 });
  }
  const rl = rateLimit(req, { limit: 30, windowMs: 60_000, userId: uid, scope: "user" });
  if (!rl.success) return rateLimitResponse();

  const plans = await listPlans(uid);
  trackEventAsync({ event: "plans_page_viewed", userId: uid });
  return NextResponse.json({
    plans: plans.map((p) => ({ ...p, url: `${SITE_URL}/p/${p.id}` })),
  });
}

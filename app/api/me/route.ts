/**
 * GET /api/me — ملف المستخدم كما يراه الخادم.
 *
 * سبب وجود المسار: كل صفحة محمية كانت تنتظر قراءة Firestore من المتصفح
 * (`getDoc(doc(db,"users",uid))`)، وتلك القراءة لم تكن تعود أحياناً خلال 10
 * ثوان: خمسة تحميلات من عشرة لـ/profile انتهت بخطأ بسببها. الخادم يقرأ المستند
 * بمفاتيح الإدارة، ويرجع JSON، والعميل يخزّنه في AuthContext للجلسة كلها.
 *
 * القراءة محدودة بزمن هنا أيضاً: مسار لا ينتهي هو نفس العطل في مكان آخر.
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/src/lib/firebase-admin';
import { rateLimit, rateLimitResponse } from '@/src/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** سقف زمني لكل خطوة (تحقق الرمز، قراءة المستند). أقصر من سقف العميل. */
const STEP_DEADLINE_MS = 6_000;

class StepTimeout extends Error {
  constructor() {
    super('deadline-exceeded');
    this.name = 'StepTimeout';
  }
}

function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new StepTimeout()), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function noStore(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

/** يحوّل Timestamps إلى نصوص حتى يبقى الـJSON قابلاً للقراءة على العميل. */
function plain(value: unknown): unknown {
  if (value && typeof value === 'object') {
    const maybe = value as { toDate?: () => Date; toMillis?: () => number };
    if (typeof maybe.toDate === 'function') return maybe.toDate().toISOString();
    if (Array.isArray(value)) return value.map(plain);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = plain(v);
    return out;
  }
  return value;
}

export async function GET(req: NextRequest) {
  const rl = rateLimit(req, { limit: 60, windowMs: 60_000 });
  if (!rl.success) return rateLimitResponse();

  const header = req.headers.get('Authorization');
  if (!header?.startsWith('Bearer ')) return noStore({ error: 'auth_required' }, 401);

  let decoded: { uid: string; email?: string; name?: string };
  try {
    decoded = await withDeadline(adminAuth.verifyIdToken(header.slice(7).trim()), STEP_DEADLINE_MS);
  } catch (error) {
    const timedOut = error instanceof StepTimeout;
    console.error('[api/me] token verification failed', {
      code: timedOut ? 'deadline-exceeded' : 'unauthenticated',
    });
    return noStore({ error: timedOut ? 'deadline-exceeded' : 'unauthenticated' }, timedOut ? 504 : 401);
  }

  const uid = decoded.uid;
  const ref = adminDb.collection('users').doc(uid);

  try {
    const snap = await withDeadline(ref.get(), STEP_DEADLINE_MS);
    if (!snap.exists) {
      // مستخدم جديد بلا مستند: يُنشأ هنا مرة واحدة بدل أن يكتبه المتصفح.
      const created = {
        uid,
        email: decoded.email ?? '',
        name: decoded.name ?? null,
        profile_completed: false,
        created_at: new Date().toISOString(),
      };
      await withDeadline(ref.set(created, { merge: true }), STEP_DEADLINE_MS);
      return noStore({ profile: created, created: true });
    }
    return noStore({ profile: plain(snap.data()) as Record<string, unknown>, created: false });
  } catch (error) {
    const timedOut = error instanceof StepTimeout;
    const code = timedOut ? 'deadline-exceeded' : 'unavailable';
    console.error('[api/me] profile read failed', { uid, code });
    return noStore({ error: code }, timedOut ? 504 : 503);
  }
}
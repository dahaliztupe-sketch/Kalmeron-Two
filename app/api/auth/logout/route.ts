/**
 * /api/auth/logout — clear the session cookie and any auxiliary auth state.
 *
 * The actual Firebase sign-out happens client-side (via `signOut(auth)`),
 * but we still expose a server endpoint that:
 *   1. Clears the `__session` cookie used by middleware/RSC for SSR auth.
 *   2. Returns 204 No Content so the client can simply `await fetch(...)`.
 *
 * Idempotent — safe to call when no session exists.
 */
import { NextRequest, NextResponse } from 'next/server';
import { assertSameOrigin, CsrfError } from '@/src/lib/security/csrf';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// `kal_session` is the marker cookie the client (contexts/AuthContext.tsx) sets
// on sign-in and clears on sign-out. It has to be in this list, otherwise this
// endpoint leaves the marker behind and the app still looks signed in.
const SESSION_COOKIES = ['__session', 'session', 'firebase-auth-token', 'kal_session'];

function buildResponse(): NextResponse {
  const res = new NextResponse(null, { status: 204 });
  for (const name of SESSION_COOKIES) {
    res.cookies.set({
      name,
      value: '',
      path: '/',
      httpOnly: true,
      // codeql[js/user-controlled-bypass]: NODE_ENV is set by the build system,
      // not by user input. This only affects the cookie's Secure flag, which
      // is a browser hint — not a server-side security gate.
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 0,
      expires: new Date(0),
    });
  }
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

export async function POST(req: NextRequest) {
  // تسجيل الخروج يغيّر حالة الجلسة، فهو طلب كتابة: يُشترط نفس الأصل حتى لا
  // يستطيع موقع آخر إنزاله من صفحته وقطع جلسة الزائر.
  try {
    assertSameOrigin(req);
  } catch (e) {
    if (e instanceof CsrfError) {
      return NextResponse.json({ error: 'forbidden', message: 'طلب من أصل غير موثوق' }, { status: 403 });
    }
    throw e;
  }
  return buildResponse();
}

// لا GET: كانت صورة في صفحة أي موقع (`<img src="/api/auth/logout">`) تقطع جلسة
// الزائر. تسجيل الخروج فعل كتابة، ولا يقع بطلب آمن من أصل آخر.

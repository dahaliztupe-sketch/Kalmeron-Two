import { NextRequest, NextResponse } from 'next/server';
import { saveFeedback } from '@/src/lib/feedback/store';
import { isValidEmail } from '@/src/lib/newsletter/subscribers';
import { rateLimit, rateLimitResponse } from '@/src/lib/security/rate-limit';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, { limit: 5, windowMs: 60_000 });
  if (!rl.success) return rateLimitResponse();

  let body: { message?: string; email?: string; page?: string; locale?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid_json' }, { status: 400 });
  }

  const email = (body.email || '').trim();
  if (email && !isValidEmail(email)) {
    return NextResponse.json({ ok: false, error: 'invalid_email' }, { status: 400 });
  }

  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    undefined;

  const result = await saveFeedback({
    message: body.message || '',
    email: email || undefined,
    page: body.page,
    locale: body.locale,
    ip,
  });

  if (!result.ok) {
    const status = result.reason === 'invalid_message' ? 400 : 500;
    return NextResponse.json({ ok: false, error: result.reason || 'failed' }, { status });
  }
  return NextResponse.json({
    ok: true,
    message: 'وصلتنا ملاحظتك، شكراً! نقرأ كل الرسائل لكن لا نعد برد.',
  });
}

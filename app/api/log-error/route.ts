import { NextRequest, NextResponse } from 'next/server';
import { rateLimit, rateLimitResponse } from '@/src/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FIELD = 4000;

function clip(value: unknown, max: number = MAX_FIELD): string | undefined {
  if (typeof value !== 'string' || value.length === 0) return undefined;
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

/**
 * Client error sink.
 *
 * Prints the record to the server console so it lands in the hosting runtime
 * logs, where it can be searched without a third-party account or a new env
 * var. Before this, client failures were only `console.error` in the visitor's
 * browser and nobody ever saw them.
 *
 * Deliberately unauthenticated: failures happen before sign-in too. The payload
 * is clipped, rate limited per IP, and never stored or forwarded anywhere.
 */
export async function POST(req: NextRequest) {
  const rl = rateLimit(req, { limit: 30, windowMs: 60_000 });
  if (!rl.success) return rateLimitResponse();

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const message = clip(body?.message);
  if (!message) {
    return NextResponse.json({ error: 'message required' }, { status: 400 });
  }

  const extra =
    body?.extra && typeof body.extra === 'object'
      ? clip(JSON.stringify(body.extra), 1000)
      : undefined;

  const record = {
    source: clip(body?.source, 80) ?? 'client',
    message,
    url: clip(body?.url, 500),
    stack: clip(body?.stack),
    extra,
    ua: clip(req.headers.get('user-agent'), 200),
  };

  // One line per failure so it greps cleanly in the runtime logs.
  console.error('[client-error]', JSON.stringify(record));

  return new NextResponse(null, { status: 204 });
}

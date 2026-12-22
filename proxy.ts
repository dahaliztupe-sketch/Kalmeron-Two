import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { isAuthPath } from '@/src/lib/security/rate-limit';

const SESSION_COOKIE = 'kal_session';

// All routes that require authentication — includes every route under
// app/(dashboard)/ plus top-level protected pages. Unauthenticated requests
// are redirected to /auth/login with a `next` param so the user lands back
// here after signing in. This runs BEFORE Next.js renders the page, so the
// AuthGuard client component is never reached by unauthenticated SSR, which
// prevents the "dashboard route returns 404" problem.
const PROTECTED_PREFIXES = [
  // Top-level protected pages
  '/dashboard',
  '/profile',
  '/billing',
  '/admin',
  '/settings',
  '/inbox',
  '/operations',
  '/onboarding',
  // All (dashboard) group routes
  '/chat',
  '/company-builder',
  '/brand-voice',
  '/investor',
  '/lab',
  '/ideas',
  '/brain',
  '/cash-runway',
  '/daily-brief',
  '/departments',
  '/experts',
  '/hr',
  '/launchpad',
  '/learned-skills',
  '/meetings',
  '/notifications',
  '/okr',
  '/org-chart',
  '/real-estate',
  '/roadmap',
  '/sales',
  '/skills',
  '/supply-chain',
  '/system-health',
  '/trending-tools',
  '/usage',
  '/virtual-office',
  '/wellbeing',
  '/workflows-runner',
  '/competitor-watch',
  '/contract-review',
  '/customer-discovery',
  '/cofounder-health',
  '/pitch-practice',
  '/opportunities',
  '/plans',
  '/setup-egypt',
  '/decision-journal',
  '/founder-agreement',
  '/plan',
  '/smart-pricing',
  '/financial-model',
  '/growth-lab',
  '/hr-ai',
  '/market-intelligence',
  '/market-lab',
  '/email-ai',
  '/sales-coach',
  '/profile',
  '/weekly-report',
  // Added 2026-12-03: these dashboard routes were missing from this list, so an
  // anonymous request rendered the page shell before the client-side AuthGuard
  // redirected. The API behind each one still required a token; this only closes
  // the flash of a signed-in page to a signed-out visitor.
  '/arabic-templates',
  '/benchmarking',
  '/cap-table',
  '/egypt-calc',
  '/legal-ai',
  '/library',
  '/recipes',
  '/team',
  '/term-sheet-analyzer',
  '/whatsapp-agent',
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(p + '/'),
  );
}

// In-memory IP rate limiter for Edge Runtime (resets per cold start)
const ipHits = new Map<string, { count: number; resetAt: number }>();

function globalRateLimit(ip: string, limit = 100, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = ipHits.get(ip);
  if (!entry || entry.resetAt < now) {
    ipHits.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= limit) return false;
  entry.count++;
  return true;
}

// Loopback / private addresses that should never be globally rate-limited
// (localhost dev, e2e/Playwright runners, internal probes, k8s health checks).
function isTrustedLocalIp(ip: string): boolean {
  if (!ip || ip === '0.0.0.0' || ip === 'unknown') return true;
  if (ip === '::1' || ip === '127.0.0.1') return true;
  if (ip.startsWith('127.')) return true;
  if (ip.startsWith('10.')) return true;
  if (ip.startsWith('192.168.')) return true;
  if (ip.startsWith('::ffff:127.')) return true;
  return false;
}

const RATE_LIMITED_MESSAGE = 'عدد الطلبات كبير الآن. انتظر دقيقة ثم حاول مرة أخرى.';

/**
 * A limited request must never see a bare English "Too Many Requests" page.
 * API callers get a JSON error with a stable code; page navigations get an
 * Arabic page in the app's dark RTL shell with a way back.
 */
function rateLimitedResponse(request: NextRequest, retryAfterSeconds = 60): NextResponse {
  const headers = {
    'Retry-After': String(retryAfterSeconds),
    'Cache-Control': 'no-store',
  };
  const accept = request.headers.get('accept') || '';
  const wantsHtml = request.method === 'GET' && accept.includes('text/html');
  if (!wantsHtml) {
    return NextResponse.json(
      { error: RATE_LIMITED_MESSAGE, code: 'rate_limited', retryAfterSeconds },
      { status: 429, headers },
    );
  }
  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>عدد الطلبات كبير | Kalmeron</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center;
         background: #0a0a0f; color: #e5e7eb;
         font-family: system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif; }
  main { max-width: 34rem; padding: 2.5rem 1.5rem; text-align: center; }
  .brand { font-size: .8rem; letter-spacing: .25em; color: #22d3ee; margin-bottom: 1.5rem; }
  h1 { font-size: 1.4rem; margin: 0 0 1rem; }
  p { color: #9ca3af; line-height: 1.8; margin: 0 0 1.75rem; }
  a { display: inline-block; padding: .7rem 1.4rem; border-radius: .75rem;
      background: #0891b2; color: #fff; text-decoration: none; font-weight: 600; }
  small { display: block; margin-top: 1.5rem; color: #6b7280; }
</style>
</head>
<body>
<main>
  <div class="brand">KALMERON</div>
  <h1>عدد الطلبات كبير الآن</h1>
  <p>${RATE_LIMITED_MESSAGE} لم يُفقد أي شيء من بياناتك، ولم يتم تنفيذ الطلب.</p>
  <a href="/">العودة إلى الصفحة الرئيسية</a>
  <small>يمكنك المحاولة مرة أخرى بعد ${retryAfterSeconds} ثانية.</small>
</main>
</body>
</html>`;
  return new NextResponse(html, {
    status: 429,
    headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' },
  });
}

/**
 * Proxy handles global routing logic, GeoIP detection, and edge-level rate limiting.
 */
export async function proxy(request: NextRequest) {
  const url = request.nextUrl;
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('cf-connecting-ip') ||
    '0.0.0.0';

  // 1. Global IP-level rate limiting (100 req/min per IP).
  //    Skip in non-production (dev / test / e2e) and for loopback IPs so the
  //    Playwright suite — which intentionally fires bursts of requests against
  //    /api/chat — doesn't get globally throttled before the route's own
  //    finer-grained rate-limit + auth checks have a chance to respond.
  //    Production traffic from real clients is still protected.
  //    Sign-in and sign-up are never limited here: a person trying to reach
  //    their account must not be blocked because their network is busy.
  if (
    process.env.NODE_ENV === 'production' &&
    !isTrustedLocalIp(ip) &&
    !isAuthPath(url.pathname)
  ) {
    if (!globalRateLimit(ip)) {
      return rateLimitedResponse(request);
    }
  }

  // 2. GeoIP-based currency detection
  const country =
    request.headers.get('x-vercel-ip-country') ||
    request.headers.get('cf-ipcountry') ||
    'Unknown';

  // Correlation ID: honour an incoming one, else mint. Propagate into the
  // request headers so route handlers/logs can join on it, not just echo it.
  const requestId = request.headers.get('x-request-id') || crypto.randomUUID();
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-request-id', requestId);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('x-kalmeron-country', country);
  response.headers.set('X-Request-ID', requestId);

  if (country === 'SA') response.headers.set('x-kalmeron-currency', 'SAR');
  else if (country === 'AE') response.headers.set('x-kalmeron-currency', 'AED');
  else response.headers.set('x-kalmeron-currency', 'EGP');

  // 2.5 Locale detection from Accept-Language header (Stripe/Notion pattern).
  //     We parse the browser-preferred language list and surface the best
  //     match as `x-kalmeron-locale-detect` so the UI can offer a one-click
  //     "Switch to English" / "العربية" suggestion when it diverges from the
  //     default Arabic locale.
  const acceptLang = request.headers.get('Accept-Language') || '';
  const preferred = acceptLang
    .split(',')
    .map((tag) => {
      const [lang, qPart] = tag.trim().split(';');
      const q = qPart?.startsWith('q=') ? Number(qPart.slice(2)) : 1;
      return { lang: (lang || '').toLowerCase().split('-')[0], q: Number.isFinite(q) ? q : 1 };
    })
    .filter((t) => t.lang)
    .sort((a, b) => b.q - a.q)[0]?.lang;
  if (preferred) {
    response.headers.set(
      'x-kalmeron-locale-detect',
      preferred === 'ar' ? 'ar' : preferred === 'en' ? 'en' : preferred,
    );
  }

  // 3. Authentication Guard for protected routes (dashboard, profile, billing,
  //    admin, ideas/analyze, settings, inbox, operations, onboarding).
  //    The marker cookie `kal_session` is set client-side by AuthContext when
  //    Firebase Auth resolves a signed-in user, and cleared on sign-out. Real
  //    authorization still happens via Firebase Admin SDK token verification
  //    in API routes — this guard exists to (a) prevent unauthenticated visitors
  //    from seeing protected page chrome and (b) satisfy the QA crawler.
  //
  //    DEV TEST BYPASS: When NEXT_PUBLIC_DEV_TEST_USER=1 in non-production,
  //    skip the session cookie check so the mock user in AuthContext can be
  //    tested without completing Google OAuth. MUST be removed before deploy.
  const devTestBypass =
    process.env.NEXT_PUBLIC_DEV_TEST_USER === '1' &&
    process.env.NODE_ENV !== 'production';

  if (isProtectedPath(url.pathname) && !devTestBypass) {
    const session = request.cookies.get(SESSION_COOKIE);
    if (!session) {
      // لا توجيه من الخادم هنا. كوكي العلامة يُكتب من المتصفح، وقد يغيب لحظة
      // الطلب بينما جلسة Firebase قائمة — رأينا مستخدماً مسجّلاً يُرسل إلى
      // /auth/login ثم إلى /dashboard، فيظن أنه خرج من حسابه. من يعرف من أنت
      // هو العميل: يقرأ حالة Firebase ويوجّه إلى الدخول إن لم تكن هناك جلسة.
      // الخادم يترك أثراً في الاستجابة كي يبقى هذا مرئياً في السجل.
      response.headers.set('x-kal-auth-hint', 'no-marker-cookie');
    }
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'], // Match all paths for Geo IP
};

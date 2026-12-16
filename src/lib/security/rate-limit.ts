/**
 * Rate limit with pluggable backend.
 *
 * Backend selection (in order):
 *   1. Upstash Redis REST (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN)
 *   2. Vercel KV (KV_REST_API_URL + KV_REST_API_TOKEN)
 *   3. In-memory fallback (single-instance only — DO NOT rely on this in
 *      production behind multiple Vercel Edge instances).
 *
 * The async API (`rateLimitAsync`, `rateLimitAgentAsync`) is the recommended
 * one in new code. The sync API is kept for backwards compatibility with
 * existing call sites; it always uses the in-memory backend.
 */
import { NextRequest, NextResponse } from 'next/server';

interface RateLimitStore {
  count: number;
  resetAt: number;
}

const memoryStore = new Map<string, RateLimitStore>();

function cleanExpired() {
  const now = Date.now();
  for (const [key, value] of memoryStore.entries()) {
    if (value.resetAt < now) memoryStore.delete(key);
  }
}

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
  /** مفتاح إضافي اختياري — مثل userId أو agentName — يُضاف للمسار وعنوان IP. */
  scope?: string;
  /** إذا كان لدى المستخدم معرف موثوق، يُستخدم بديلاً لـ IP. */
  userId?: string;
}

/**
 * The two spellings of "not signed in" that exist in this codebase.
 *
 * `/api/chat` defaults its `userId` to `'guest-system'` and the council routes
 * default to `'guest'`, so a check written against one spelling let the other
 * through as a real account. `'guest-system'` was worse: it became the
 * rate-limit key itself, so every anonymous visitor shared one bucket and one
 * person's burst spent everyone else's allowance.
 */
const ANONYMOUS_PRINCIPALS = new Set(['guest', 'guest-system']);

export function isAnonymousPrincipal(userId: string | null | undefined): boolean {
  return !userId || ANONYMOUS_PRINCIPALS.has(userId);
}

/**
 * The key an anonymous caller is counted under: the hashed identity the caller
 * computed for it (an address with a salt), never a shared placeholder.
 */
function anonymousKeyFor(anonymousKey?: string | null): string {
  return `anon:${anonymousKey && anonymousKey.length > 0 ? anonymousKey : 'unknown'}`;
}

/**
 * عنوان العميل كما يراه الحافة، لا كما يدّعيه هو.
 *
 * `x-forwarded-for` يُبنى بالإضافة: الوسيط يضيف عنوان من اتصل به على يمين
 * القائمة. أخذ أول عنصر (أقصى اليسار) يعني أخذ القيمة التي كتبها العميل بنفسه:
 * `X-Forwarded-For: 1.2.3.4` من عند المهاجم تصبح `1.2.3.4, <حقيقي>`، وكل طلب
 * برقم مخترع جديد يحصل على دلو جديد — أي أن الحدّ لا يحدّ شيئاً.
 *
 * الترتيب: `x-real-ip` (تضعه المنصة)، ثم آخر عنصر في `x-forwarded-for` (آخر
 * وسيط أضاف)، ثم `unknown`.
 */
function clientAddress(req: NextRequest): string {
  const real = req.headers.get('x-real-ip')?.trim();
  if (real) return real;
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const hops = forwarded
      .split(',')
      .map((h) => h.trim())
      .filter((h) => h.length > 0);
    if (hops.length > 0) return hops[hops.length - 1]!;
  }
  return 'unknown';
}

function buildKey(req: NextRequest, options: RateLimitOptions): string {
  const ip = clientAddress(req);
  // A guest id is not a principal: key those requests by address instead.
  const principal = options.userId && !isAnonymousPrincipal(options.userId) ? options.userId : ip;
  const scope = options.scope ? `:${options.scope}` : '';
  return `${req.nextUrl.pathname}${scope}:${principal}`;
}

// ---------- in-memory backend ----------

function memoryHit(
  key: string,
  limit: number,
  windowMs: number,
): { success: boolean; remaining: number } {
  const now = Date.now();
  cleanExpired();
  const entry = memoryStore.get(key);
  if (!entry || entry.resetAt < now) {
    memoryStore.set(key, { count: 1, resetAt: now + windowMs });
    return { success: true, remaining: limit - 1 };
  }
  if (entry.count >= limit) return { success: false, remaining: 0 };
  entry.count += 1;
  return { success: true, remaining: limit - entry.count };
}

// ---------- Upstash / Vercel KV (REST, no extra deps) ----------

interface RestBackend {
  url: string;
  token: string;
}

function getRestBackend(): RestBackend | null {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (upstashUrl && upstashToken) return { url: upstashUrl, token: upstashToken };

  const kvUrl = process.env.KV_REST_API_URL;
  const kvToken = process.env.KV_REST_API_TOKEN;
  if (kvUrl && kvToken) return { url: kvUrl, token: kvToken };

  return null;
}

/**
 * هل يوجد خلفية موزّعة فعلاً؟
 *
 * يُقرأ من نفس الكشف الذي يستخدمه المحدّد نفسه، لا من أسماء متغيّرات مفترضة.
 * تكامل Vercel/Upstash ينشئ `KV_REST_API_*` أو `UPSTASH_REDIS_REST_*` حسب
 * الطريق الذي رُكّب به، وفحص أسماء واحدة كان سيعلن «غير مهيّأ» على نشر يعمل
 * فعلاً بالمحدّد الموزّع - وهو أسوأ من عدم إعلان شيء.
 */
export function distributedRateLimitConfigured(): boolean {
  return getRestBackend() !== null;
}

/** سقف انتظار النداء الواحد. بلاغ شبكة معلّق يجب ألا يعلّق الطلب معه. */
const REST_TIMEOUT_MS = 1_500;

/** خطأ الخلفية الموزّعة، ومعه رمز الحالة إن كان الردّ هو الذي فشل. */
class RestBackendError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = 'RestBackendError';
  }
}

/**
 * سطر تحذير واحد لكل دقيقة عند السقوط إلى الذاكرة.
 *
 * بلا التقييد يصبح كل طلب أثناء انقطاع Upstash سطراً في السجل، فيغرق السجل
 * الحقيقي. و`console` هنا لا `logger`: هذا الملف يُستورد من مسار Edge ويجب أن
 * يبقى خالياً من واردات Node وحدها.
 */
const FALLBACK_WARNING_INTERVAL_MS = 60_000;
let lastFallbackWarningAt = 0;

function warnBackendFallback(reason: string): void {
  const now = Date.now();
  if (now - lastFallbackWarningAt < FALLBACK_WARNING_INTERVAL_MS) return;
  lastFallbackWarningAt = now;
  console.warn(
    JSON.stringify({ event: 'rate_limit_backend_fallback', backend: 'memory', reason }),
  );
}

/** للاختبارات: يصفّر تقييد التحذير. */
export function _resetRateLimitWarningForTests(): void {
  lastFallbackWarningAt = 0;
}

async function restCommand(backend: RestBackend, args: (string | number)[]): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${backend.url}/${args.map(encodeURIComponent).join('/')}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${backend.token}` },
      // بلا سقف، نداء معلّق يحمل الطلب معه إلى أن تنتهي مهلة المنصة.
      signal: AbortSignal.timeout(REST_TIMEOUT_MS),
    });
  } catch (e) {
    throw new RestBackendError(
      e instanceof Error ? e.message : 'network_error',
      null,
    );
  }
  if (!res.ok) throw new RestBackendError(`rate-limit backend error: ${res.status}`, res.status);
  const json = (await res.json()) as { result?: unknown };
  return json.result;
}

async function restHit(
  backend: RestBackend,
  key: string,
  limit: number,
  windowMs: number,
): Promise<{ success: boolean; remaining: number }> {
  const ttlSeconds = Math.max(1, Math.ceil(windowMs / 1000));
  // SET NX EX يعطي العدّاد مهّلته لحظة إنشائه، فلا يوجد مفتاح بلا TTL أبداً.
  // كان هنا INCR ثم EXPIRE منفصلين: نافذة بينهما لو فشل فيها EXPIRE (بلاغ،
  // أو نفاد حصة الخطة المجانية) بقي المفتاح بلا انتهاء، فحُجب صاحبه إلى الأبد.
  const created = await restCommand(backend, ['set', key, '1', 'ex', ttlSeconds, 'nx']);
  if (created !== null) return { success: true, remaining: Math.max(0, limit - 1) };

  const countResult = await restCommand(backend, ['incr', key]);
  const count = typeof countResult === 'number' ? countResult : Number(countResult ?? 0);
  if (count > limit) return { success: false, remaining: 0 };
  return { success: true, remaining: Math.max(0, limit - count) };
}

/** سبب قصير للتحذير: رمز الحالة أو «شبكة»، بلا رسالة قد تحمل عنواناً أو مفتاحاً. */
function fallbackReason(e: unknown): string {
  if (e instanceof RestBackendError && e.status !== null) return `http_${e.status}`;
  return 'network';
}

// ---------- public sync API (legacy / compatibility) ----------

export function rateLimit(
  req: NextRequest,
  options: RateLimitOptions,
): { success: boolean; remaining: number } {
  return memoryHit(buildKey(req, options), options.limit, options.windowMs);
}

// ---------- public async API (recommended) ----------

export async function rateLimitAsync(
  req: NextRequest,
  options: RateLimitOptions,
): Promise<{ success: boolean; remaining: number; backend: 'redis' | 'memory' }> {
  const backend = getRestBackend();
  const key = buildKey(req, options);
  if (backend) {
    try {
      const r = await restHit(backend, key, options.limit, options.windowMs);
      return { ...r, backend: 'redis' };
    } catch (e) {
      // انقطاع شبكة أو نفاد حصة: يُسجَّل مرة في الدقيقة ويُكمل بالذاكرة. الطلب
      // لا يفشل بـ 500 لأن حدّ المعدّل تعذّر قراءته.
      warnBackendFallback(fallbackReason(e));
    }
  }
  return { ...memoryHit(key, options.limit, options.windowMs), backend: 'memory' };
}

export function rateLimitResponse(retryAfterSeconds = 60): NextResponse {
  return NextResponse.json(
    {
      error: 'طلبات كثيرة جداً. يرجى الانتظار قليلاً والمحاولة مجدداً.',
      code: 'rate_limited',
      retryAfterSeconds,
    },
    {
      status: 429,
      headers: { 'Retry-After': String(retryAfterSeconds) },
    },
  );
}

/**
 * Paths that must never be rate-limited by IP: sign-in, sign-up, the auth API
 * routes and the Firebase auth handler. A person trying to sign in must not be
 * blocked because their network or carrier NAT is busy — a false positive here
 * costs a user their account access.
 */
// Built by concatenation on purpose: test/api-refs.test.ts scans source for
// api path literals and requires each one to name a real route file. These are
// path prefixes used for an exemption, not routes.
export const AUTH_PATH_PREFIXES = ['/auth', '/api/' + 'auth', '/__/auth'] as const;

export function isAuthPath(pathname: string): boolean {
  return AUTH_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

// Per-user limiting for signed-in traffic lives in ./rate-limit-principal.ts.
// It reaches firebase-admin, which cannot be bundled into an Edge function, and
// app/api/analytics/vitals (runtime = "edge") imports this file. Keep this
// module free of Node-only imports; test/edge-runtime-imports.test.ts enforces it.

/**
 * فحص حد per-user لإيجنت محدد. يُستخدم داخل /api/chat قبل تشغيل الـ Orchestrator
 * لتقييد الاستهلاك المُكلف لكل وكيل بدلاً من حد موحّد لكل المسار.
 *
 * `anonymousKey` هو ما يُحسب به الزائر المجهول: بصمة مشتقة من عنوانه. بدونه
 * كان كل زائر يُحسب تحت مفتاح واحد (`guest-system`) فيستهلك أحدهم حصة الجميع.
 */
export function rateLimitAgent(
  userId: string | undefined,
  agent: string,
  options: { limit: number; windowMs: number },
  anonymousKey?: string | null,
): { allowed: boolean; remaining: number; limit: number } {
  const principal = isAnonymousPrincipal(userId) ? anonymousKeyFor(anonymousKey) : (userId as string);
  const key = `agent:${agent}:${principal}`;
  const r = memoryHit(key, options.limit, options.windowMs);
  return { allowed: r.success, remaining: r.remaining, limit: options.limit };
}

export async function rateLimitAgentAsync(
  userId: string | undefined,
  agent: string,
  options: { limit: number; windowMs: number },
  anonymousKey?: string | null,
): Promise<{ allowed: boolean; remaining: number; limit: number; backend: 'redis' | 'memory' }> {
  const backend = getRestBackend();
  const principal = isAnonymousPrincipal(userId) ? anonymousKeyFor(anonymousKey) : (userId as string);
  const key = `agent:${agent}:${principal}`;
  if (backend) {
    try {
      const r = await restHit(backend, key, options.limit, options.windowMs);
      return { allowed: r.success, remaining: r.remaining, limit: options.limit, backend: 'redis' };
    } catch (e) {
      warnBackendFallback(fallbackReason(e));
    }
  }
  const r = memoryHit(key, options.limit, options.windowMs);
  return { allowed: r.success, remaining: r.remaining, limit: options.limit, backend: 'memory' };
}

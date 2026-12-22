import { NextResponse } from 'next/server';
import { adminDb } from '@/src/lib/firebase-admin';
import { toErrorMessage } from '@/src/lib/errors/to-message';
import { listAvailableProviders } from '@/src/lib/llm/providers';
import { distributedRateLimitConfigured } from '@/src/lib/security/rate-limit';
import { validateStartup } from '@/src/lib/startup';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  Pragma: 'no-cache',
} as const;

type CheckStatus =
  | 'connected'
  | 'unreachable'
  | 'disabled'
  | 'configured'
  | 'unconfigured'
  | 'protected'
  | 'unprotected'
  // An optional service this deployment does not run. Not a fault.
  | 'not_deployed'
  // A module with no probe behind it. Says nothing about whether it works.
  | 'not_checked';

async function withTimeout<T>(ms: number, fn: () => Promise<T>): Promise<T> {
  return await Promise.race([
    fn(),
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`timeout_${ms}ms`)), ms),
    ),
  ]);
}

async function safe<T>(label: string, fn: () => Promise<T>): Promise<[string, CheckStatus, unknown?]> {
  try {
    const v = await withTimeout(3_000, fn);
    return [label, 'connected', v];
  } catch (e: unknown) {
    return [label, 'unreachable', toErrorMessage(e)];
  }
}

/** Ping a Python sidecar's /health endpoint and return its JSON payload. */
async function pingService(url: string): Promise<{ ok: boolean; [k: string]: unknown }> {
  // `url` is always one of PDF_WORKER_URL / EGYPT_CALC_URL / LLM_JUDGE_URL /
  // EMBEDDINGS_WORKER_URL — operator-controlled env vars (default localhost:PORT).
  // The path appended is the fixed literal "/health". No user input reaches here.
  // codeql[js/server-side-request-forgery]
  const res = await fetch(`${url}/health`, {
    signal: AbortSignal.timeout(3_000),
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<{ ok: boolean; [k: string]: unknown }>;
}

export async function GET() {
  validateStartup();
  const timestamp = new Date().toISOString();

  // codeql[js/user-controlled-bypass]: NODE_ENV === 'test' here is only one
  // of three explicit opt-in flags (MOCK_AUTH / NEXT_PUBLIC_MOCK_AUTH /
  // NODE_ENV=test). It selects a mocked health-check response for CI — there
  // is no security decision; all real-auth paths are preserved in production.
  const isMockMode =
    process.env.MOCK_AUTH === 'true' ||
    process.env.NEXT_PUBLIC_MOCK_AUTH === 'true' ||
    process.env.NODE_ENV === 'test';

  if (isMockMode) {
    return NextResponse.json(
      {
        status: 'healthy',
        timestamp,
        version: process.env.npm_package_version || '0.1.0',
        // شكل الردّ واحد في الوضعين، فلا يتغيّر ما يقرأه المراقب حسب البيئة.
        distributedRateLimitConfigured: false,
        mock: true,
        checks: {
          firestore: 'disabled',
          knowledgeGraph: 'disabled',
          learningLoop: 'not_checked',
          virtualMeeting: 'not_checked',
          launchpad: 'not_checked',
          expertFactory: 'not_checked',
          pdfWorker: 'not_deployed',
          egyptCalc: 'not_deployed',
          llmJudge: 'not_deployed',
          embeddingsWorker: 'not_deployed',
        } as Record<string, CheckStatus>,
        meta: { mode: 'mock' },
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  }

  const checks: Record<string, CheckStatus> = {};
  const meta: Record<string, unknown> = {};

  // ── Core infrastructure ───────────────────────────────────────────────────
  const [firestoreLabel, firestoreStatus] = await safe('firestore', async () => {
    await adminDb.collection('_health').doc('ping').get();
    return true;
  });
  checks[firestoreLabel] = firestoreStatus;

  // Knowledge Graph / Neo4j has been removed
  checks.knowledgeGraph = 'disabled';

  // ── Feature subsystems ────────────────────────────────────────────────────
  // These are in-process modules, not services. Nothing probes them, so saying
  // "connected" was a guess. Report that they are unchecked instead.
  checks.learningLoop = 'not_checked';
  checks.virtualMeeting = 'not_checked';
  checks.launchpad = 'not_checked';
  checks.expertFactory = 'not_checked';

  // ── Python sidecars ───────────────────────────────────────────────────────
  // These sidecars are optional: the validate-your-idea path never calls them.
  // A default localhost URL made them report "unreachable" on every request,
  // which turned the whole endpoint into a permanent alarm. Ping only what an
  // operator actually configured; otherwise say it is not deployed.
  const sidecars: Array<[keyof typeof checks, string | undefined]> = [
    ['pdfWorker', process.env.PDF_WORKER_URL],
    ['egyptCalc', process.env.EGYPT_CALC_URL],
    ['llmJudge', process.env.LLM_JUDGE_URL],
    ['embeddingsWorker', process.env.EMBEDDINGS_WORKER_URL],
  ];

  const sidecarData: Record<string, unknown> = {};
  for (const [label, url] of sidecars) {
    if (!url) {
      checks[label] = 'not_deployed';
      continue;
    }
    const [, status, data] = await safe(label, () => pingService(url));
    checks[label] = status;
    if (data && typeof data === 'object') sidecarData[label] = data;
  }

  Object.assign(meta, sidecarData);

  // ── LLM providers ─────────────────────────────────────────────────────────
  try {
    const availableProviders = listAvailableProviders();
    checks.llmProviders = availableProviders.length > 0 ? 'configured' : 'unconfigured';
    meta.llmProviders = availableProviders;
  } catch {
    checks.llmProviders = 'unconfigured';
  }

  // ── VM providers ──────────────────────────────────────────────────────────
  const hasE2B = !!process.env.E2B_API_KEY;
  const hasDaytona = !!(process.env.DAYTONA_API_KEY && process.env.DAYTONA_API_URL);
  checks.virtualOffice = hasE2B || hasDaytona ? 'configured' : 'unconfigured';
  meta.virtualOfficeProvider = hasE2B ? 'e2b' : hasDaytona ? 'daytona' : 'stub';

  // ── Omnichannel ───────────────────────────────────────────────────────────
  checks.whatsapp = process.env.WHATSAPP_ACCESS_TOKEN ? 'configured' : 'unconfigured';
  checks.telegram = process.env.TELEGRAM_BOT_TOKEN ? 'configured' : 'unconfigured';
  checks.email = (process.env.RESEND_API_KEY || process.env.SENDGRID_API_KEY) ? 'configured' : 'unconfigured';
  meta.emailProvider = process.env.RESEND_API_KEY ? 'resend' : process.env.SENDGRID_API_KEY ? 'sendgrid' : 'none';

  // ── Billing ───────────────────────────────────────────────────────────────
  checks.stripe = process.env.STRIPE_SECRET_KEY ? 'configured' : 'unconfigured';
  checks.fawry = (process.env.FAWRY_MERCHANT_CODE && process.env.FAWRY_SECURITY_KEY) ? 'configured' : 'unconfigured';

  // ── Rate limiting ─────────────────────────────────────────────────────────
  // منطقي فقط: هل للمحدّد خلفية موزّعة أصلاً. العنوان والرمز لا يُعادان أبداً.
  // بلا هذا العلم كان نشر سقط إلى الذاكرة المحلية يبدو مثل نشر يعمل، والفرق
  // بينهما أن الحدّ في الأول لكل نسخة على حدة ولا شيء بينها.
  const distributedRateLimit = distributedRateLimitConfigured();
  checks.rateLimit = distributedRateLimit ? 'configured' : 'unconfigured';
  meta.rateLimitBackend = distributedRateLimit ? 'distributed' : 'memory';

  // ── Secrets & auth ────────────────────────────────────────────────────────
  checks.cron = process.env.CRON_SECRET ? 'protected' : 'unprotected';
  checks.firebaseAdmin = (
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY ||
    (process.env.FIREBASE_ADMIN_PROJECT_ID && process.env.FIREBASE_ADMIN_CLIENT_EMAIL && process.env.FIREBASE_ADMIN_PRIVATE_KEY)
  ) ? 'configured' : 'unconfigured';

  // ── Recent launch runs ────────────────────────────────────────────────────
  try {
    const snap = await adminDb.collection('launch_runs').orderBy('updatedAt', 'desc').limit(5).get();
    meta.recentLaunchRuns = snap.docs.map((d) => ({ id: d.id, status: (d.data() as { status?: string }).status }));
  } catch {
    meta.recentLaunchRuns = [];
  }

  // ── Overall status ────────────────────────────────────────────────────────
  // Only things a visitor actually touches count against the status. A sidecar
  // the operator never configured is not a fault, and neither is a provider
  // that this deployment does not use.
  const criticalDown =
    checks.firestore === 'unreachable' ||
    sidecars.some(([label]) => checks[label] === 'unreachable');

  const degraded =
    criticalDown ||
    checks.firebaseAdmin === 'unconfigured' ||
    checks.llmProviders === 'unconfigured';

  return NextResponse.json(
    {
      status: degraded ? 'degraded' : 'healthy',
      timestamp,
      version: process.env.npm_package_version || '0.1.0',
      distributedRateLimitConfigured: distributedRateLimit,
      checks,
      meta,
    },
    {
      // PRR alerting: a monitor keying on HTTP status must see failure.
      // Critical dependency down -> 503; merely degraded config stays 200
      // with status:'degraded' so optional integrations don't page anyone.
      status: criticalDown ? 503 : 200,
      headers: NO_STORE_HEADERS,
    }
  );
}

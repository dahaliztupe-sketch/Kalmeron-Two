import { uptimeLabel } from '@/src/lib/status/uptime-label';
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "حالة النظام | توافر خدمات Kalmeron AI",
  description: "تابع حالة خدمات Kalmeron AI في الوقت الفعلي: توافر API، المساعدون الذكيون، قواعد البيانات، وخدمة المصادقة. سجل الحوادث والأداء التاريخي.",
};

/**
 * Public status page — surfaces the latest health-probe results so customers
 * can self-serve "is Kalmeron down?" without contacting support.
 *
 * Reads `_health/probe-summary` written by `/api/cron/health-probe`.
 */
import { adminDb } from '@/src/lib/firebase-admin';
import { PublicShell } from '@/components/layout/PublicShell';
import LiveWorkers from './_live-workers';
import { SITE_URL } from '@/src/lib/site';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 30;

interface ProbeSummary {
  updatedAt?: { toMillis?: () => number } | null;
  status?: 'ok' | 'degraded' | 'down';
  checks?: Record<string, string>;
  windowMinutes?: number;
  uptimePct?: number;
  samples?: number;
  okSamples?: number;
  /** Set when the summary came from a check run while rendering, not the cron. */
  live?: boolean;
  /** ISO timestamp of a live check. */
  liveAt?: string;
}

async function loadSummary(): Promise<ProbeSummary | null> {
  try {
    const doc = await adminDb.collection('_health').doc('probe-summary').get();
    if (!doc.exists) return null;
    return doc.data() as ProbeSummary;
  } catch {
    return null;
  }
}

/**
 * Check the services now, for when the daily probe has not stored a summary
 * yet (a fresh deployment, or the first day). Without this the page told
 * visitors "no measurement yet" even though /api/health answers in under a
 * second — a status page that refuses to look is worse than no status page.
 */
/**
 * The live check is cached for a minute. Without it every visitor to a public
 * page triggers a full health run (Firestore read plus sidecar pings), which
 * costs a second of latency per view and turns the status page into load on
 * the thing it is measuring.
 */
const LIVE_TTL_MS = 60_000;
let liveCache: { at: number; value: ProbeSummary | null } | null = null;

async function liveSummary(): Promise<ProbeSummary | null> {
  const now = Date.now();
  if (liveCache && now - liveCache.at < LIVE_TTL_MS) return liveCache.value;
  try {
    // The site's own resolved address, so this self-call follows a domain change
    // with the links instead of keeping its own copy of the host.
    const base = SITE_URL;
    // `base` comes from operator-controlled env vars and the path is a fixed
    // literal; no user input reaches the URL.
    // codeql[js/server-side-request-forgery]
    const res = await fetch(`${base}/api/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      status?: string;
      checks?: Record<string, string>;
      timestamp?: string;
    };
    const status: ProbeSummary['status'] =
      body.status === 'healthy' ? 'ok' : body.status === 'degraded' ? 'degraded' : 'down';
    const value: ProbeSummary = {
      status,
      checks: body.checks ?? {},
      live: true,
      liveAt: body.timestamp,
    };
    liveCache = { at: now, value };
    return value;
  } catch {
    liveCache = { at: now, value: null };
    return null;
  }
}

/**
 * Group the checks by what a visitor actually cares about. Nineteen flat rows
 * made the page read as a wall of internal module names; nothing is hidden —
 * a key that fits no group falls through to "أخرى".
 */
const CHECK_GROUPS: { title: string; note?: string; keys: string[] }[] = [
  {
    title: 'الخدمات الأساسية',
    keys: ['firestore', 'firebaseAdmin', 'llmProviders', 'cron'],
  },
  {
    title: 'المدفوعات والمراسلة',
    keys: ['stripe', 'fawry', 'email', 'whatsapp', 'telegram'],
  },
  {
    title: 'المحرّكات المساعدة',
    keys: ['pdfWorker', 'egyptCalc', 'llmJudge', 'embeddingsWorker'],
  },
  {
    title: 'وحدات داخلية',
    note: 'وحدات تعمل داخل التطبيق نفسه، ولا يوجد لها فحص مستقل. حالتها هنا تعني أن أحدًا لم يقسها، لا أنها معطّلة.',
    keys: ['learningLoop', 'virtualMeeting', 'launchpad', 'expertFactory', 'virtualOffice', 'knowledgeGraph'],
  },
];

function pillColor(state: string): string {
  if (state === 'ok' || state === 'connected' || state === 'operational') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  // Not deployed / not checked / disabled say nothing is wrong, so they must not
  // wear the red of a failure.
  if (state === 'not_deployed' || state === 'not_checked' || state === 'disabled') return 'bg-neutral-500/15 text-neutral-300 border-neutral-500/30';
  if (state === 'unknown') return 'bg-neutral-500/15 text-neutral-300 border-neutral-500/30';
  if (state === 'degraded' || state === 'unconfigured') return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
}

function labelAr(key: string): string {
  const map: Record<string, string> = {
    firestore: 'قاعدة البيانات',
    knowledgeGraph: 'الرسم المعرفي',
    learningLoop: 'حلقة التعلّم',
    virtualMeeting: 'الاجتماعات الافتراضية',
    launchpad: 'منصّة الإطلاق',
    expertFactory: 'مصنع الخبراء',
    virtualOffice: 'المكتب الافتراضي',
    whatsapp: 'واتساب',
    telegram: 'تيليجرام',
    email: 'البريد الإلكتروني',
    cron: 'المهام المجدوَلة',
    firebaseAdmin: 'Firebase Admin',
    llmProviders: 'مزوّدو الذكاء الاصطناعي',
    pdfWorker: 'محرّك ملفات PDF',
    egyptCalc: 'حاسبة الضرائب المصرية',
    llmJudge: 'مُقيّم جودة المخرجات',
    embeddingsWorker: 'محرّك البحث الدلالي',
    stripe: 'المدفوعات الدولية',
    fawry: 'فوري',
  };
  // A raw English key on an Arabic page reads as a half-finished screen.
  return map[key] ?? key;
}

/** The state words come from /api/health in English; show them in Arabic. */
function stateAr(state: string): string {
  const map: Record<string, string> = {
    connected: 'متصل',
    ok: 'سليم',
    operational: 'يعمل',
    degraded: 'أداء منخفض',
    down: 'متوقف',
    unreachable: 'لا يستجيب',
    disabled: 'معطّل',
    configured: 'مُهيّأ',
    unconfigured: 'غير مُهيّأ',
    protected: 'محمي',
    unprotected: 'غير محمي',
    not_deployed: 'غير منشور',
    not_checked: 'غير مفحوص',
    unknown: 'غير معروف',
  };
  return map[state] ?? state;
}

export default async function StatusPage() {
  const stored = await loadSummary();
  const summary = stored ?? (await liveSummary());
  const uptime = uptimeLabel(summary ?? {});
  // No summary means the scheduled probe has not reported yet — usually because
  // CRON_SECRET was just added. That is "nothing measured", not "degraded": the
  // page used to open on an amber "some services are running slowly" badge that
  // nobody had measured.
  const measured = summary !== null;
  const overall: 'ok' | 'degraded' | 'down' | 'unknown' = summary?.status ?? 'unknown';
  const checks = summary?.checks ?? {};
  const groupedChecks = (() => {
    const entries = Object.entries(checks) as [string, unknown][];
    const used = new Set<string>();
    const groups = CHECK_GROUPS.map((g) => {
      const mine = entries.filter(([k]) => g.keys.includes(k));
      mine.forEach(([k]) => used.add(k));
      return { title: g.title, note: g.note, entries: mine };
    });
    const rest = entries.filter(([k]) => !used.has(k));
    if (rest.length > 0) groups.push({ title: 'أخرى', note: undefined, entries: rest });
    return groups.filter((g) => g.entries.length > 0);
  })();

  const updated = summary?.updatedAt?.toMillis?.()
    ? new Date(summary.updatedAt.toMillis!()).toLocaleString('ar-EG')
    : summary?.live && summary.liveAt
      ? `${new Date(summary.liveAt).toLocaleString('ar-EG')} (فحص مباشر)`
      : 'لم يتم القياس بعد';

  const headlineAr =
    !measured ? 'لم يصل أي قياس بعد'
    : overall === 'ok' ? 'كل الأنظمة تعمل بشكل طبيعي'
    : overall === 'degraded' ? 'بعض الخدمات تعمل بأداء منخفض'
    : 'يوجد عُطل عام';

  return (
    <PublicShell>
      <div dir="rtl" className="max-w-3xl mx-auto p-8">
        <h1 className="text-3xl font-bold mb-2">حالة منصّة كلميرون</h1>
        <p className="text-neutral-400 mb-8">آخر تحديث: {updated}</p>

        <div className={`rounded-2xl border p-6 mb-8 ${pillColor(overall)}`}>
          <div className="text-2xl font-bold">{headlineAr}</div>
          {uptime && (
            <div className="text-sm mt-2 opacity-80">{uptime}</div>
          )}
        </div>

        {Object.entries(checks).length === 0 && (
          <div className="text-neutral-400 text-sm">
            لم يصل أي قياس بعد، وتعذّر الفحص المباشر الآن. تعيد الصفحة المحاولة عند كل فتح.
          </div>
        )}
        {groupedChecks.map((group) => (
          <section key={group.title} className="mb-8">
            <h2 className="text-xl font-semibold mb-2">{group.title}</h2>
            {group.note && <p className="text-xs text-neutral-400 mb-3 leading-6">{group.note}</p>}
            <div className="grid sm:grid-cols-2 gap-3">
              {group.entries.map(([k, v]) => (
                <div key={k} className={`rounded-xl border p-4 flex items-center justify-between ${pillColor(String(v))}`}>
                  <span className="font-medium">{labelAr(k)}</span>
                  <span className="text-xs tracking-wider opacity-80">{stateAr(String(v))}</span>
                </div>
              ))}
            </div>
          </section>
        ))}

        <LiveWorkers />

        <div className="mt-10 text-sm text-neutral-400 leading-7">
          <p>
            تفحص هذه الصفحة الخدمات مباشرة عند فتحها، وتحفظ نتيجة الفحص المجدول مرة
            واحدة يوميًا (الحد المجاني في الاستضافة يمنع تكرار الفحص أكثر من مرة
            يوميًا).
            للحوادث الكبرى، يرجى مراجعة <a href="/trust" className="underline hover:text-white">مركز الثقة</a>{' '}
          </p>
        </div>
      </div>
    </PublicShell>
  );
}

"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, AlertCircle, RefreshCw } from "lucide-react";

interface LegacySample {
  plan: string;
  storedLimit: number | null;
  storedMonthly: number | null;
  rescaledMonthly: number | null;
  shownMonthly: number;
}

interface ReconcileReport {
  generatedAt: string;
  scanned: number;
  changed: number;
  clamped: number;
  written: number;
  wouldWrite: number;
  migrated: number;
  dryRun: boolean;
  pages: number;
  legacy: { wallets: number; credits: number; activeWallets: number; sample: LegacySample[] };
}

function Tile({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-text-secondary text-xs mb-1">{label}</div>
        <div className="text-2xl font-extrabold text-white tabular-nums">{value.toLocaleString("en-US")}</div>
        {hint && <div className="text-[11px] text-text-secondary/70 mt-1">{hint}</div>}
      </CardContent>
    </Card>
  );
}

export default function ReconcileReportPage() {
  const { user, loading: authLoading } = useAuth();
  const [data, setData] = useState<ReconcileReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [nonce, setNonce] = useState<number>(0);

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch("/api/admin/reconcile-report", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body?.message || `HTTP ${res.status}`);
        }
        const json = (await res.json()) as ReconcileReport;
        if (!cancelled) setData(json);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "unknown");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user, authLoading, nonce]);

  return (
    <AppShell>
      <div dir="rtl" className="max-w-6xl mx-auto px-4 md:px-8 py-8 space-y-8">
        <header>
          <h1 className="font-display text-3xl font-extrabold text-white mb-1">مطابقة الأرصدة</h1>
          <p className="text-text-secondary text-sm">
            ما ستفعله مهمة المطابقة الليلية لو نُفِّذت الآن. هذه الصفحة تقرأ فقط: لا تكتب رصيداً ولا تغيّر حدّاً،
            ولا تسجّل شيئاً في سجل التشغيل. الأرقام هنا هي نفسها التي تُسجَّل في سطر <span className="font-mono text-xs">wallet_reconcile</span> الليلي.
          </p>
        </header>

        {loading && <div className="flex items-center gap-3 text-text-secondary"><Loader2 className="h-4 w-4 animate-spin" /> جارِ القراءة...</div>}

        {error && (
          <Card className="border-rose-500/30 bg-rose-500/[0.06]">
            <CardContent className="flex items-start gap-3 p-4 text-sm text-rose-200">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <div>
                <div className="font-bold mb-1">تعذّر التحميل</div>
                <div className="text-rose-200/80">{error}</div>
                <div className="text-rose-200/60 mt-2 text-xs">تأكّد أنّك مُسجَّل بحساب Platform Admin (مُضاف في PLATFORM_ADMIN_UIDS).</div>
              </div>
            </CardContent>
          </Card>
        )}

        {data && (
          <>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Tile label="محافظ ممسوحة" value={data.scanned} hint={`${data.pages} صفحة`} />
              <Tile label="تحتاج تغييراً" value={data.changed} hint={`منها ${data.clamped} ستُقصّ`} />
              <Tile label="كانت ستُكتب" value={data.wouldWrite} hint="لو نُفِّذت بلا تجفيف" />
              <Tile label="كُتب فعلاً" value={data.written} hint={`مهاجرة: ${data.migrated} — التجفيف ${data.dryRun ? "مفعّل" : "مطفأ"}`} />
            </div>

            <Card>
              <CardHeader>
                <CardTitle>المحافظ القديمة</CardTitle>
                <CardDescription>
                  محافظ حدّها المخزَّن ليس حدّاً لأي خطة حالية. {data.legacy.wallets.toLocaleString("en-US")} محفظة تحمل{" "}
                  {data.legacy.credits.toLocaleString("en-US")} رصيداً، منها {data.legacy.activeWallets.toLocaleString("en-US")} استُهلك منها شيء فعلاً.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {data.legacy.sample.length === 0 ? (
                  <p className="text-sm text-text-secondary">لا محافظ قديمة الآن.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-text-secondary border-b border-white/[0.06]">
                          <th className="text-right py-3 font-semibold">الخطة</th>
                          <th className="text-left py-3 font-semibold tabular-nums">الحدّ المخزَّن</th>
                          <th className="text-left py-3 font-semibold tabular-nums">الرصيد المخزَّن</th>
                          <th className="text-left py-3 font-semibold tabular-nums">يُعرض اليوم</th>
                          <th className="text-left py-3 font-semibold tabular-nums">لو أُعيد تحجيمه</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.legacy.sample.map((row, i) => (
                          <tr key={`${row.plan}-${i}`} className="border-b border-white/[0.04] last:border-0">
                            <td className="py-3 text-white">{row.plan}</td>
                            <td className="text-left tabular-nums text-text-secondary">{row.storedLimit ?? "—"}</td>
                            <td className="text-left tabular-nums text-text-secondary">{row.storedMonthly ?? "—"}</td>
                            <td className="text-left tabular-nums text-white">{row.shownMonthly}</td>
                            <td className="text-left tabular-nums text-white">{row.rescaledMonthly ?? "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="flex items-center justify-between text-[11px] text-text-secondary/60">
              <span>آخر قراءة: {new Date(data.generatedAt).toLocaleString("ar-EG-u-nu-latn")}</span>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setError(null);
                  setNonce((n) => n + 1);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-2.5 py-1.5 text-text-secondary hover:text-white hover:border-white/20"
              >
                <RefreshCw className="h-3 w-3" /> اقرأ مرة أخرى
              </button>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

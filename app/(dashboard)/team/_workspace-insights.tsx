"use client";

/**
 * Workspace insight panels for /team.
 *
 * Two endpoints existed with nothing calling them: `/api/account/audit`
 * (guarded by `audit:read`) and `/api/account/usage` (guarded by
 * `billing:read`). Both need a workspace id, which this page already has, so
 * this is where they belong.
 *
 * The panels are honest about authority: a member without the permission gets
 * a plain explanation, not an empty list that looks like "nothing happened".
 */

import * as React from "react";
import { apiJson } from "@/src/lib/api-client";
import { AlertTriangle, Activity, Gauge, Loader2 } from "lucide-react";

interface AuditEntry {
  id: string;
  action?: string;
  resource?: string;
  actorId?: string;
  ip?: string;
  createdAt?: { seconds?: number; toDate?: () => Date } | string | null;
}

interface UsageSummary {
  tier?: string;
  limits: { dailyAgentRuns: number; monthlyTokens: number; monthlyCostUSD: number };
  usage: { dailyRuns: number; monthlyTokens: number; monthlyCostUSD: number };
  percent: { dailyRuns: number; monthlyTokens: number; monthlyCostUSD: number };
}

function toDate(v: AuditEntry["createdAt"]): Date | null {
  if (!v) return null;
  if (typeof v === "object" && "toDate" in v && typeof v.toDate === "function") return v.toDate();
  if (typeof v === "object" && "seconds" in v && v.seconds) return new Date(v.seconds * 1000);
  const d = new Date(v as string);
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmt(n: number): string {
  return n.toLocaleString("ar-EG", { maximumFractionDigits: 2 });
}

export function WorkspaceInsights({ workspaceId }: { workspaceId: string }) {
  const [audit, setAudit] = React.useState<AuditEntry[] | null>(null);
  const [auditError, setAuditError] = React.useState("");
  const [usage, setUsage] = React.useState<UsageSummary | null>(null);
  const [usageError, setUsageError] = React.useState("");

  React.useEffect(() => {
    if (!workspaceId) return;
    let alive = true;

    async function load() {
      setAudit(null);
      setUsage(null);
      setAuditError("");
      setUsageError("");
      const qs = `?workspaceId=${encodeURIComponent(workspaceId)}`;

      try {
        const r = await apiJson<{ entries: AuditEntry[] }>(`/api/account/audit${qs}`);
        if (alive) setAudit(r.entries ?? []);
      } catch (e) {
        if (alive) setAuditError(e instanceof Error ? e.message : "تعذّر تحميل السجل");
      }

      try {
        const r = await apiJson<{ summary: UsageSummary }>(`/api/account/usage${qs}`);
        if (alive) setUsage(r.summary);
      } catch (e) {
        if (alive) setUsageError(e instanceof Error ? e.message : "تعذّر تحميل الاستخدام");
      }
    }

    void load();
    return () => {
      alive = false;
    };
  }, [workspaceId]);

  if (!workspaceId) return null;

  const bars: { label: string; pct: number; detail: string }[] = usage
    ? [
        {
          label: "تشغيلات اليوم",
          pct: usage.percent.dailyRuns,
          detail: `${fmt(usage.usage.dailyRuns)} من ${fmt(usage.limits.dailyAgentRuns)}`,
        },
        {
          label: "توكنات الشهر",
          pct: usage.percent.monthlyTokens,
          detail: `${fmt(usage.usage.monthlyTokens)} من ${fmt(usage.limits.monthlyTokens)}`,
        },
        {
          label: "تكلفة الشهر",
          pct: usage.percent.monthlyCostUSD,
          detail: `$${fmt(usage.usage.monthlyCostUSD)} من $${fmt(usage.limits.monthlyCostUSD)}`,
        },
      ]
    : [];

  return (
    <div className="mt-6 space-y-4">
      <section className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
          <Gauge size={14} className="text-cyan-400" /> استخدام المساحة
          {usage?.tier && (
            <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-neutral-400">
              {usage.tier}
            </span>
          )}
        </h2>

        {usageError ? (
          <p className="flex items-start gap-1.5 text-xs text-neutral-500">
            <AlertTriangle size={12} className="mt-0.5 shrink-0" />
            {usageError === "forbidden"
              ? "الاستخدام متاح لأدوار المالك والمالية فقط."
              : usageError}
          </p>
        ) : !usage ? (
          <p className="flex items-center gap-2 text-xs text-neutral-500">
            <Loader2 size={12} className="animate-spin" /> جاري التحميل...
          </p>
        ) : (
          <div className="space-y-3">
            {bars.map((b) => (
              <div key={b.label}>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="text-neutral-300">{b.label}</span>
                  <span className="font-mono text-neutral-500" dir="ltr">
                    {b.detail} · {b.pct}%
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className={
                      b.pct >= 90
                        ? "h-full rounded-full bg-rose-500"
                        : b.pct >= 70
                          ? "h-full rounded-full bg-amber-500"
                          : "h-full rounded-full bg-cyan-500"
                    }
                    style={{ width: `${Math.min(100, Math.max(0, b.pct))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
          <Activity size={14} className="text-cyan-400" /> سجل النشاط
        </h2>

        {auditError ? (
          <p className="flex items-start gap-1.5 text-xs text-neutral-500">
            <AlertTriangle size={12} className="mt-0.5 shrink-0" />
            {auditError === "forbidden"
              ? "سجل النشاط متاح للمالك فقط."
              : auditError}
          </p>
        ) : !audit ? (
          <p className="flex items-center gap-2 text-xs text-neutral-500">
            <Loader2 size={12} className="animate-spin" /> جاري التحميل...
          </p>
        ) : audit.length === 0 ? (
          <p className="text-xs text-neutral-500">
            لا يوجد نشاط مسجّل على هذه المساحة بعد. يُسجَّل كل إجراء حسّاس تلقائيًا عند حدوثه.
          </p>
        ) : (
          <ul className="divide-y divide-white/[0.05]">
            {audit.slice(0, 30).map((e) => {
              const d = toDate(e.createdAt);
              return (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2 text-[11px]">
                  <div className="min-w-0">
                    <span className="font-mono text-white/80" dir="ltr">
                      {e.action ?? "—"}
                    </span>
                    {e.resource && (
                      <span className="ms-2 text-neutral-500" dir="ltr">
                        {e.resource}
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 text-neutral-500">
                    {d ? d.toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" }) : "—"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

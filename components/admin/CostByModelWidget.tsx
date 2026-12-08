"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DollarSign } from "lucide-react";

interface CostEntry {
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  calls: number;
}

export function CostByModelWidget() {
  const { user } = useAuth();
  const [entries, setEntries] = useState<CostEntry[]>([]);
  // من أين جاء الرقم: السجل الحقيقي أو لا شيء. لا نعرض ذاكرة النسخة كتكلفة اليوم.
  const [source, setSource] = useState<'ledger' | 'unavailable' | null>(null);
  const [turns, setTurns] = useState<number>(0);
  // تكلفة اليوم الكلية من السجل. لا تُنسب لكل نموذج، لأن السجل يحفظ عدّاد
  // استدعاءات لكل نموذج لا تكلفة لكل نموذج.
  const [totalCost, setTotalCost] = useState<number>(0);
  const [truncated, setTruncated] = useState(false);
  const [tokensPerModel, setTokensPerModel] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let cancel = false;
    (async () => {
      try {
        const token = await user.getIdToken();
        const r = await fetch(`/api/admin/llm-audit?summary=byModel`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
        if (!cancel) {
          setEntries(j.byModel || []);
          setSource(j.source === 'ledger' || j.source === 'unavailable' ? j.source : null);
          setTurns(typeof j.turns === 'number' ? j.turns : 0);
          // المسار يسمّي المجموع `totalUsd`؛ `costUsd` احتياط لشكل أقدم.
          const dayTotal = typeof j.totalUsd === 'number' ? j.totalUsd : j.costUsd;
          setTotalCost(typeof dayTotal === 'number' && Number.isFinite(dayTotal) ? dayTotal : 0);
          setTruncated(Boolean(j.truncated));
          setTokensPerModel(j.tokensPerModel !== false);
          setErr(null);
        }
      } catch (e: unknown) {
        if (!cancel) setErr(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => {
      cancel = true;
    };
  }, [user]);

  // النسبة على عدد الاستدعاءات: الرقم الوحيد الذي يحمله السجل لكل نموذج.
  const totalCalls = entries.reduce((s, e) => s + e.calls, 0);

  return (
    <Card className="bg-dark-surface/60 border-white/10">
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle className="text-white text-base flex items-center gap-2">
          <DollarSign className="w-4 h-4 text-emerald-400" />
          تكلفة اليوم واستدعاءات كل نموذج
        </CardTitle>
        <span className="text-sm font-bold text-emerald-400">${totalCost.toFixed(4)}</span>
      </CardHeader>
      <CardContent>
        {loading ? (
          <p className="text-sm text-text-secondary">جاري التحميل...</p>
        ) : err ? (
          <p className="text-sm text-rose-300">
            {err.includes("forbidden") || err.includes("auth_required")
              ? "متاح للمشرفين فقط."
              : `تعذر جلب البيانات: ${err}`}
          </p>
        ) : source === 'unavailable' ? (
          <p className="text-sm text-rose-300">سجل التكلفة غير متاح الآن، ولا نعرض رقماً من ذاكرة النسخة.</p>
        ) : entries.length === 0 ? (
          <p className="text-sm text-text-secondary">لا توجد استدعاءات بعد.</p>
        ) : (
          <ul className="space-y-2">
            {entries.map((e) => {
              const pct = totalCalls > 0 ? (e.calls / totalCalls) * 100 : 0;
              return (
                <li key={e.model} className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span className="font-mono text-xs text-white">{e.model}</span>
                    <span className="text-text-secondary text-xs">
                      {e.calls.toLocaleString("ar-EG")} استدعاء
                      {tokensPerModel
                        ? ` • ${(e.inputTokens + e.outputTokens).toLocaleString("ar-EG")} رمز`
                        : ""}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-brand-cyan to-brand-blue"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {source === "ledger" && !loading && !err && (
          <p className="mt-3 text-[11px] text-text-secondary">
            من سجل turn_costs • {turns.toLocaleString("ar-EG")} دور • يوم UTC
            {" • "}التكلفة الكلية أعلاه؛ السجل لا يحمل تكلفة لكل نموذج، فالأشرطة على عدد الاستدعاءات
            {truncated ? " • القراءة بلغت السقف، فالمجموع حدّ أدنى" : ""}
            {tokensPerModel ? "" : " • الرموز لا تُنسب لكل نموذج"}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

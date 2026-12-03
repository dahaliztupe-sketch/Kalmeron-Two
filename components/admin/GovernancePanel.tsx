"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ShieldCheck } from "lucide-react";

interface RiskFinding {
  id: string;
  level: "low" | "medium" | "high" | "critical";
  category: "cost" | "reliability" | "performance";
  title: string;
}

interface RemediationStep {
  action: string;
  rationale: string;
  requiresApproval: boolean;
  rollbackable: boolean;
}

interface RemediationPlan {
  riskId: string;
  riskTitle: string;
  steps: RemediationStep[];
}

const LEVEL_STYLE: Record<string, string> = {
  critical: "bg-rose-500/10 border-rose-500/30 text-rose-300",
  high: "bg-amber-500/10 border-amber-500/30 text-amber-300",
  medium: "bg-cyan-500/10 border-cyan-500/30 text-cyan-300",
  low: "bg-emerald-500/10 border-emerald-500/30 text-emerald-300",
};

const LEVEL_LABEL: Record<string, string> = {
  critical: "حرج",
  high: "مرتفع",
  medium: "متوسط",
  low: "منخفض",
};

const CATEGORY_LABEL: Record<string, string> = {
  cost: "تكلفة",
  reliability: "موثوقية",
  performance: "أداء",
};

/**
 * Risks the governance layer detects, with the remediation plan for each.
 *
 * The rules live in src/ai/admin/{observer,analyst,planner}.agent.ts and read
 * real invocation metrics: cost ceiling reached, failure rate, latency. Nothing
 * surfaced them until this panel, so the admin page showed drift but not what to
 * do about it.
 */
export function GovernancePanel() {
  const { user } = useAuth();
  const [risks, setRisks] = useState<RiskFinding[]>([]);
  const [plans, setPlans] = useState<RemediationPlan[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let cancel = false;
    (async () => {
      try {
        const token = await user.getIdToken();
        const r = await fetch("/api/admin/governance", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
        if (!cancel) {
          setRisks(Array.isArray(j.risks) ? j.risks : []);
          setPlans(Array.isArray(j.plans) ? j.plans : []);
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

  const planFor = (riskId: string) => plans.find((p) => p.riskId === riskId);

  return (
    <Card className="bg-dark-surface/60 border-white/10">
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle className="text-white text-base flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          حوكمة الوكلاء
        </CardTitle>
        <span className="text-xs text-text-secondary">{risks.length} مخاطرة</span>
      </CardHeader>
      <CardContent>
        {loading ? (
          <p className="text-sm text-text-secondary">جاري التحميل...</p>
        ) : err ? (
          <p className="text-sm text-rose-300">
            {err.includes("forbidden") || err.includes("auth_required")
              ? "متاح للمشرفين فقط (أضف بريدك إلى ADMIN_EMAILS)."
              : `تعذر جلب تقرير الحوكمة: ${err}`}
          </p>
        ) : risks.length === 0 ? (
          <p className="text-sm text-text-secondary">
            لا توجد مخاطر مكتشفة الآن: التكلفة داخل السقف، ومعدلات النجاح وزمن الاستجابة في النطاق الطبيعي.
          </p>
        ) : (
          <ul className="space-y-2 max-h-80 overflow-y-auto">
            {risks.slice(0, 12).map((risk) => {
              const plan = planFor(risk.id);
              return (
                <li key={risk.id} className={`p-3 rounded-lg border text-sm ${LEVEL_STYLE[risk.level] ?? LEVEL_STYLE.low}`}>
                  <div className="flex justify-between items-start gap-3">
                    <span className="font-semibold">{risk.title}</span>
                    <span className="text-[11px] whitespace-nowrap opacity-80">
                      {LEVEL_LABEL[risk.level] ?? risk.level} • {CATEGORY_LABEL[risk.category] ?? risk.category}
                    </span>
                  </div>
                  {plan && plan.steps.length > 0 && (
                    <ol className="mt-2 space-y-1 text-xs opacity-90 list-decimal ps-4">
                      {plan.steps.map((step, i) => (
                        <li key={`${risk.id}-${i}`}>
                          {step.action}
                          <span className="opacity-70"> — {step.rationale}</span>
                          {step.requiresApproval && <span className="opacity-70"> (يحتاج موافقة)</span>}
                        </li>
                      ))}
                    </ol>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

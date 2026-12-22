import { SCORE_LABELS_AR, weightedScore, type PlanScores, type ValidatedPlan } from "@/src/lib/plan/validated-plan";
import { verificationLinks } from "@/src/lib/plan/verification-links";

const VERDICT = {
  proceed: { label: "مضي", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  refine: { label: "تحسين قبل البدء", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
  stop: { label: "إيقاف", cls: "bg-rose-500/15 text-rose-300 border-rose-500/30" },
} as const;

const BASIS = { assumption: "افتراض", user_fact: "معلومة منك", needs_check: "يحتاج تحقق" } as const;

function Points({ title, items }: { title: string; items: ValidatedPlan["risks"] }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <h3 className="font-bold text-white mb-3">{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-neutral-400">لا يوجد</p>
      ) : (
        <ul className="space-y-2 text-sm text-neutral-300">
          {items.map((p, i) => (
            <li key={i} className="flex gap-2">
              <span>{p.text}</span>
              <span className="shrink-0 rounded-full border border-white/10 px-2 py-0.5 text-[11px] text-neutral-400">
                {BASIS[p.basis]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export interface StageGateView {
  stage: string;
  companyStage: string;
  labelAr: string;
  purposeAr: string;
  exit: { text: string; target: number; unitAr: string; basis: "needs_check" };
  tasks: { action: string; days: number; workflowId?: string }[];
  next: { stage: string; labelAr: string } | null;
  met: boolean;
  unmet: string[];
}

export function PlanView({
  plan,
  sources = [],
  stageGate,
}: {
  plan: ValidatedPlan;
  /** Real web results the plan was written against. Empty means nothing was searched. */
  sources?: { title?: string; url: string }[];
  /** Where the founder is on the path, and the number that moves them on. */
  stageGate?: StageGateView | null;
}) {
  const v = VERDICT[plan.verdict];
  const swotEmpty =
    plan.swot.strengths.length === 0 &&
    plan.swot.weaknesses.length === 0 &&
    plan.swot.opportunities.length === 0 &&
    plan.swot.threats.length === 0;
  // The compact plan (guests) leaves the long sections empty on purpose. Rendering
  // four "none" boxes and an empty customer paragraph makes the page look broken,
  // so say once that this is the short version instead.
  const compact = swotEmpty && plan.competitors.length === 0 && !plan.targetCustomer.trim();
  return (
    <div className="space-y-5 plan-print" data-testid="plan-view">
      <style>{`@media print{body{background:#fff!important}header,footer,nav{display:none!important}.plan-print,.plan-print *{color:#111!important;background:transparent!important;border-color:#bbb!important}}`}</style>
      <div className={`rounded-2xl border p-5 ${v.cls}`}>
        <div className="text-sm opacity-80 mb-1">الحكم</div>
        <div className="text-2xl font-bold mb-2">{v.label}</div>
        <p className="text-sm leading-7">{plan.verdictReason}</p>
        {plan.scores && (
          <div className="mt-4 space-y-2" aria-label="درجات معايير الحكم">
            <p className="text-sm font-bold">الدرجة الكلية {weightedScore(plan.scores)}/100
              <span className="font-normal opacity-80"> — الحكم مشتق من الدرجات بعتبات ثابتة: 68+ مضي، 45–67 تحسين، أقل من 45 إيقاف</span>
            </p>
            {(Object.keys(SCORE_LABELS_AR) as (keyof PlanScores)[]).map((k) => (
              <div key={k} className="flex items-center gap-3 text-xs">
                <span className="w-44 shrink-0">{SCORE_LABELS_AR[k]}</span>
                <span className="h-2 flex-1 rounded-full bg-black/25 overflow-hidden">
                  <span className="block h-full rounded-full bg-current opacity-70" style={{ width: `${Math.round(plan.scores![k])}%` }} />
                </span>
                <span className="w-8 text-left" dir="ltr">{Math.round(plan.scores![k])}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      {(plan.estimates ?? []).length > 0 && (
        <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <h3 className="font-bold text-white mb-1">تقديرات مصرية تقريبية</h3>
          <p className="text-xs text-neutral-400 mb-3">نطاقات تقديرية لبدء التحقق من السوق، ليست أسعارًا موثقة ولا وعدًا بنتيجة.</p>
          <ul className="space-y-2 text-sm text-neutral-300">
            {(plan.estimates ?? []).map((e, i) => (
              <li key={i}>{e.label}: <strong className="text-white">{e.lowEgp.toLocaleString("ar-EG")}–{e.highEgp.toLocaleString("ar-EG")} جنيه</strong>{e.note ? ` (${e.note})` : ""}</li>
            ))}
          </ul>
        </section>
      )}
      {compact ? (
        <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <h3 className="font-bold text-white mb-2">نسخة مختصرة</h3>
          <p className="text-sm text-neutral-300 leading-7">
            هذا تحليل مختصر: الحكم والمخاطر ونقاط التحقق والخطوات التالية. تفاصيل
            السوق والعميل المستهدف والمنافسين تُبنى في النسخة الكاملة، وهي متاحة
            بعد تسجيل الدخول.
          </p>
        </section>
      ) : (
        <>
          {plan.targetCustomer.trim() && (
            <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
              <h3 className="font-bold text-white mb-2">العميل المستهدف</h3>
              <p className="text-sm text-neutral-300 leading-7">{plan.targetCustomer}</p>
            </section>
          )}
          {!swotEmpty && (
            <div className="grid md:grid-cols-2 gap-5">
              <Points title="نقاط القوة" items={plan.swot.strengths} />
              <Points title="نقاط الضعف" items={plan.swot.weaknesses} />
              <Points title="الفرص" items={plan.swot.opportunities} />
              <Points title="التهديدات" items={plan.swot.threats} />
            </div>
          )}
        </>
      )}
      {plan.competitors.length > 0 && (
        <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <h3 className="font-bold text-white mb-3">المنافسون</h3>
          <ul className="space-y-2 text-sm text-neutral-300">
            {plan.competitors.map((c, i) => (
              <li key={i}>
                <strong className="text-white">{c.name}</strong>: {c.note}{" "}
                <span className="rounded-full border border-white/10 px-2 py-0.5 text-[11px] text-neutral-400">{BASIS[c.basis]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Points title="المخاطر" items={plan.risks} />
      {plan.toVerify.length > 0 && (
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5">
          <h3 className="font-bold text-white mb-3">تحقق منها قبل أي إنفاق</h3>
          <p className="text-xs text-neutral-400 mb-3">
            {sources.length > 0
              ? "الروابط تحت بحث جاهز على كل نقطة. التحليل استخدم مصادر الويب المذكورة أسفل الصفحة، وأي نقطة لم يجدها فيها تبقى افتراضاً يحتاج تأكيداً منك."
              : "الروابط بحث جاهز على كل نقطة. التحليل نفسه لا يملك وصولاً للإنترنت، فالناتج افتراضات تحتاج تأكيداً منك."}
          </p>
          <ul className="space-y-2 text-sm text-neutral-300 list-disc pr-5">
            {verificationLinks(plan.toVerify).map((v, i) => (
              <li key={i}>
                {v.fact}{" "}
                <a
                  href={v.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cyan-300 underline whitespace-nowrap"
                >
                  ابحث للتحقق
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {stageGate && (
        <section className="rounded-2xl border border-cyan-400/30 bg-cyan-400/5 p-5">
          <h3 className="font-bold text-white mb-2">
            {`مرحلتك الآن: ${stageGate.labelAr}`}
            {stageGate.next ? (
              <span className="text-sm font-normal text-neutral-400">{` بعدها: ${stageGate.next.labelAr}`}</span>
            ) : null}
          </h3>
          <p className="text-sm text-neutral-300 mb-3">{stageGate.purposeAr}</p>
          <p className="text-sm text-neutral-200 mb-1">
            <span className="font-bold">{`شرط الخروج: `}</span>
            {`${stageGate.exit.target} ${stageGate.exit.unitAr}`}
          </p>
          <p className="text-xs text-neutral-400 mb-4">
            {stageGate.exit.text}{" "}
            <span className="rounded-full border border-white/10 px-2 py-0.5 text-[11px]">
              {"هدف مقترح، يحتاج تحقق"}
            </span>
          </p>
          <h4 className="font-bold text-white mb-2 text-sm">
            {"ثلاث مهام لهذه المرحلة"}
          </h4>
          <ol className="space-y-2 text-sm text-neutral-300 list-decimal pr-5">
            {stageGate.tasks.map((t, i) => (
              <li key={i}>
                {t.action} <span className="text-neutral-500">{`(${t.days} يوم)`}</span>
                {t.workflowId ? (
                  <a href="/workflows" className="text-cyan-300 underline whitespace-nowrap mr-1">
                    {"افتح المسار"}
                  </a>
                ) : null}
              </li>
            ))}
          </ol>
          {stageGate.unmet.length > 0 && (
            <p className="text-xs text-neutral-400 mt-3">{stageGate.unmet.join(" ")}</p>
          )}
        </section>
      )}
      {sources.length > 0 && (
        <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <h3 className="font-bold text-white mb-3">مصادر الويب التي استند إليها التحليل</h3>
          <p className="text-xs text-neutral-400 mb-3">
            {sources.length} نتيجة من بحث حقيقي جرى وقت التحليل. افتحها وتأكد منها بنفسك قبل أي قرار.
          </p>
          <ul className="space-y-2 text-sm text-neutral-300 list-disc pr-5">
            {sources.map((s, i) => (
              <li key={i}>
                <a
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cyan-300 underline break-all"
                >
                  {s.title || s.url}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h3 className="font-bold text-white mb-3">الخطوات التالية</h3>
        <ol className="space-y-2 text-sm text-neutral-300 list-decimal pr-5">
          {plan.nextSteps.map((s, i) => (
            <li key={i}>
              {s.action}{" "}
              <span className="text-neutral-400">
                ({s.days} يوم{s.costEgp === null ? "" : `، ${s.costEgp} جنيه`})
              </span>
            </li>
          ))}
        </ol>
      </section>
      <p className="text-xs text-neutral-400 leading-6">
        هذه نتيجة تحليل آلي مبني على وصفك وافتراضات النموذج، وليست دراسة سوق موثّقة. راجع كل بند مُعلَّم «يحتاج تحقق» قبل اتخاذ قرار.
      </p>
    </div>
  );
}

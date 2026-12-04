import type { Metadata } from "next";
import Link from "next/link";
import { SAMPLE_PLAN } from "@/src/lib/seo/sample-plan";
import { SeoLandingShell } from "@/components/seo/SeoLandingShell";

export const metadata: Metadata = {
  title: "عيّنة حقيقية من تحليل الفكرة | كلميرون",
  description: `مخرج حقيقي غير معدّل من النموذج الحالي، أُنتج في ${SAMPLE_PLAN.generatedOn}. هذا ما تحصل عليه مجاناً قبل تسجيل الدخول — الحكم والمخاطر ونقاط التحقق والخطوات التالية.`,
  alternates: { canonical: "/sample" },
};

/**
 * One real output, verbatim, with its date. The model changes, so this is a
 * snapshot, not a promise: the page says so. The free short plan is what a
 * visitor gets before signup; the full version adds market, customer and
 * competitor sections after signup — we do not publish the gated version.
 */
export default function SamplePage() {
  const s = SAMPLE_PLAN;
  return (
    <SeoLandingShell
      eyebrow="عيّنة حقيقية"
      title="مخرج فعلي من تحليل الفكرة، بلا تجميل"
      description={`هذه عيّنة حقيقية غير معدّلة أُنتجت بالنموذج الحالي في ${s.generatedOn} على فكرة افتراضية كتبناها. ما تراه هو النسخة المجانية المختصرة قبل تسجيل الدخول. النموذج يتغير، فقد تختلف النتائج مع الوقت — العيّنة ليست وعداً بمحتوى محدد.`}
      breadcrumbs={[{ label: "عيّنة حقيقية" }]}
      ctaHref="/validate"
      ctaLabel="جرّب فكرتك مجاناً"
      secondaryCtaLabel="أمثلة توضيحية محاكاة"
      secondaryCtaHref="/demo"
    >
      <article className="rounded-2xl bg-white/[0.03] border border-white/10 p-6 md:p-8 space-y-8">
        <header>
          <div className="text-xs text-zinc-500 mb-2">الفكرة المدخلة ({s.sector})</div>
          <p className="text-zinc-200 leading-8">{s.idea}</p>
        </header>

        <section>
          <h2 className="text-xl font-bold text-white mb-3">الحكم</h2>
          <div className="inline-block rounded-full bg-amber-500/15 text-amber-300 text-xs px-3 py-1 mb-3">{s.verdictTitle}</div>
          <p className="text-zinc-300 leading-8">{s.verdictBody}</p>
        </section>

        <section>
          <h2 className="text-xl font-bold text-white mb-3">المخاطر</h2>
          <ul className="space-y-3">
            {s.risks.map((r) => (
              <li key={r.text} className="text-zinc-300 leading-8">
                {r.text}{" "}
                <span className="text-xs rounded-full bg-white/[0.06] text-zinc-400 px-2 py-0.5">{r.tag}</span>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className="text-xl font-bold text-white mb-3">تحقق منها قبل أي إنفاق</h2>
          <ul className="space-y-2 list-disc pr-5 text-zinc-300 leading-8">
            {s.verificationPoints.map((v) => (
              <li key={v}>{v}</li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className="text-xl font-bold text-white mb-3">
            مرحلتك الآن: {s.stage.current} — بعدها: {s.stage.next}
          </h2>
          <p className="text-zinc-300 leading-8 mb-3">{s.stage.summary}</p>
          <p className="text-zinc-300 leading-8 mb-1">
            شرط الخروج: {s.stage.exitCriterion}. {s.stage.exitNote}{" "}
            <span className="text-xs rounded-full bg-white/[0.06] text-zinc-400 px-2 py-0.5">{s.stage.exitTag}</span>
          </p>
          <ol className="space-y-2 list-decimal pr-5 text-zinc-300 leading-8 mt-3">
            {s.stage.tasks.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ol>
        </section>

        <section>
          <h2 className="text-xl font-bold text-white mb-3">الخطوات التالية</h2>
          <ol className="space-y-2 list-decimal pr-5 text-zinc-300 leading-8">
            {s.nextSteps.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ol>
        </section>

        <footer className="border-t border-white/10 pt-4 text-sm text-zinc-500 leading-7">
          {s.disclaimer} النسخة الكاملة — تفاصيل السوق والعميل المستهدف والمنافسين — تُبنى بعد تسجيل الدخول.
        </footer>
      </article>
    </SeoLandingShell>
  );
}

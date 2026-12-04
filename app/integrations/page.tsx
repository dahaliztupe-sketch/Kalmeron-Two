import type { Metadata } from "next";
import { CheckCircle2, Clock } from "lucide-react";
import { SeoLandingShell } from "@/components/seo/SeoLandingShell";
import {
  CONNECTORS,
  MCP_CANDIDATES,
  agentRoleAr,
  type McpCandidate,
} from "@/src/lib/integrations/catalog";
import { getExpertForAgentSlug } from "@/src/lib/seo/experts";

export const metadata: Metadata = {
  title: "التكاملات: ما يعمل الآن وما هو قيد التجهيز | كلميرون",
  description:
    "قائمة صريحة بتكاملات كلميرون: الستة الموصولة فعليًا في المنتج، وسبعة خوادم MCP مدروسة: واحد منها يعمل في الإنتاج الآن والباقي خطة. لا شيء هنا يُدّعى قبل أن يعمل.",
  alternates: { canonical: "/integrations" },
};

const COST_AR: Record<McpCandidate["cost"], string> = {
  free: "مجاني",
  "free-tier": "خطة مجانية",
  "paid-writes": "مجاني للقراءة، مدفوع للكتابة",
};

/** Every planned card carries this, and nothing planned is shown without it. */
const PLANNED_LABEL = "قيد التجهيز — غير موصول";
/** A server marked live only after a real call succeeded from production. */
const LIVE_LABEL = "يعمل الآن — مُثبت في الإنتاج";

const liveConnectors = Object.values(CONNECTORS);

export default function IntegrationsPage() {
  return (
    <SeoLandingShell
      eyebrow="التكاملات"
      title="ما يعمل اليوم، وما لم يُوصل بعد"
      description="ستة تكاملات موصولة فعليًا في المنتج، وسبعة أخرى مدروسة وتنتظر عملًا هندسيًا. الصفحة تفصل بينهما بدل أن تخلطهما."
      breadcrumbs={[{ label: "التكاملات" }]}
      ctaHref="/auth/signup"
      ctaLabel="جرّب ما يعمل الآن"
      secondaryCtaLabel="شاهد المساعدين"
      secondaryCtaHref="/ai-experts"
    >
      <section className="mb-14">
        <div className="flex items-center gap-2 mb-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          <h2 className="text-xl font-bold text-white">موصول الآن</h2>
        </div>
        <p className="text-sm text-zinc-400 leading-7 mb-6 max-w-2xl">
          {liveConnectors.length} تكاملات لها كود في هذا المستودع ويتصل بها المنتج. بعضها يحتاج مفتاحًا منك أولًا،
          وبعضها يعمل بلا أي مفتاح — مكتوب أمام كل واحد.
        </p>

        <div className="grid md:grid-cols-2 gap-4">
          {liveConnectors.map((c) => (
            <div
              key={c.id}
              className="rounded-2xl bg-white/[0.03] border border-emerald-500/20 p-5"
            >
              <div className="flex items-start justify-between gap-3 mb-2">
                <h3 className="text-base font-bold text-white">{c.nameAr}</h3>
                <span className="shrink-0 rounded-full bg-emerald-500/15 text-emerald-300 text-xs px-3 py-1">
                  موصول
                </span>
              </div>
              <p className="text-sm text-zinc-400 leading-7">
                {c.worksWithoutCredentials
                  ? "يعمل بلا مفتاح ولا حساب خارجي."
                  : "يحتاج ربط حسابك أو مفتاحًا من المزوّد قبل أن يرسل أو يقرأ أي شيء."}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-12">
        <div className="flex items-center gap-2 mb-2">
          <Clock className="w-5 h-5 text-amber-400" />
          <h2 className="text-xl font-bold text-white">قيد التجهيز</h2>
        </div>
        <p className="text-sm text-zinc-400 leading-7 mb-6 max-w-2xl">
          {MCP_CANDIDATES.length} خوادم MCP من مزوّدين معروفين، كل واحد مربوط بالمساعد الذي يحتاجه فعلًا في شغله.
          خادم واحد منها يعمل فعلًا: له عميل مكتوب ومُختبَر داخل هذا المستودع، ونجح منه نداء قراءة حقيقي من بيئة الإنتاج. الستة الباقية خطة: لا كود يتصل بها بعد، وهذا هو الحاجز المكتوب على كل بطاقة منها.
          وضعناها هنا لأنها الخطة، لا لأنها تعمل.
        </p>

        <div className="grid md:grid-cols-2 gap-4">
          {MCP_CANDIDATES.map((m) => {
            const roleAr = m.agents
              .map((a) => agentRoleAr(a))
              .filter(Boolean)
              .join(' · ');
            const expert = getExpertForAgentSlug(m.agents[0]!);
            return (
              <div key={m.id} className="rounded-2xl bg-white/[0.03] border border-white/10 p-5">
                <div className="flex items-start justify-between gap-3 mb-2">
                  <h3 className="text-base font-bold text-white">
                    {m.vendor}
                    <span className="text-zinc-500 font-normal"> · {roleAr}</span>
                  </h3>
                  {m.status === "live" ? (
                    <span className="shrink-0 rounded-full bg-emerald-500/15 text-emerald-300 text-xs px-3 py-1">
                      {LIVE_LABEL}
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-amber-500/15 text-amber-300 text-xs px-3 py-1">
                      {PLANNED_LABEL}
                    </span>
                  )}
                </div>
                <p className="text-sm text-zinc-300 leading-7 mb-3">{m.useAr}</p>
                <dl className="text-xs text-zinc-400 space-y-1">
                  <div>
                    <dt className="inline text-zinc-500">ما يحتاجه: </dt>
                    <dd className="inline">{m.requires}</dd>
                  </div>
                  <div>
                    <dt className="inline text-zinc-500">التكلفة عند المزوّد: </dt>
                    <dd className="inline">{COST_AR[m.cost]}</dd>
                  </div>
                  {m.blockedBy ? (
                    <div>
                      <dt className="inline text-zinc-500">الحاجز: </dt>
                      <dd className="inline">{m.blockedBy}</dd>
                    </div>
                  ) : null}
                </dl>
                <div className="mt-3 flex flex-wrap gap-4 text-xs">
                  <a
                    href={m.docsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-cyan-300 underline hover:text-cyan-200"
                  >
                    وثائق المزوّد
                  </a>
                  {expert ? (
                    <a
                      href={`/ai-experts/${expert.slug}`}
                      className="text-cyan-300 underline hover:text-cyan-200"
                    >
                      المساعد: {expert.nameAr}
                    </a>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
        <h2 className="text-lg font-bold text-white mb-2">كيف تقرأ هذه الصفحة</h2>
        <p className="text-sm text-zinc-400 leading-7">
          «موصول» تعني أن في المستودع كودًا يتصل بالمزوّد، وأن اختبارًا يفشل لو حُذف ذلك الكود. «قيد التجهيز» تعني
          عكس ذلك تمامًا: لا اتصال، ولا بيانات تخرج من حسابك، ولا وعد بتاريخ. الفصل مقصود — الصفحات القديمة كانت
          تضع أسماء أدوات لم نتصل بها يومًا تحت عنوان «متكامل مع».
        </p>
      </div>
    </SeoLandingShell>
  );
}

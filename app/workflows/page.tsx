import type { Metadata } from "next";
import { SeoLandingShell, FeatureCheck } from "@/components/seo/SeoLandingShell";
import { CalmCard } from "@/components/ui/CalmCard";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Workflow, Zap, ListChecks, Languages } from "lucide-react";
import { WORKFLOW_LIBRARY } from "@/src/lib/workflows/library";

/**
 * The list below is built from the workflow library itself. It used to be a
 * hand-written array with invented numbers (6 to 9 "agents" per path, "more than
 * fifty workflows") while the library holds 15 workflows of two to three steps,
 * and the page also promised auto-scheduling that the runner does not have.
 */
const PATHS = WORKFLOW_LIBRARY.map((w) => ({
  id: w.id,
  title: w.title,
  desc: w.description,
  steps: w.steps.length,
  agents: new Set(w.steps.map((step) => step.agent)).size,
}));

export const metadata: Metadata = {
  title: "مسارات العمل | كلميرون",
  description: `مسارات العمل: ${WORKFLOW_LIBRARY.length} مساراً جاهزاً، كل مسار خطوتان أو ثلاث ينسّقها مساعدون متخصّصون. من الفكرة إلى النموذج الأوّلي، التمويل، الإطلاق، الامتثال.`,
  alternates: { canonical: "/workflows" },
};


const PILLARS = [
  { icon: Workflow, title: "خطوات متتابعة", description: "كل مسار خطوتان أو ثلاث، كل خطوة لمساعد متخصّص، ومخرَج كل خطوة يُغذّي التالية." },
  { icon: Zap, title: "تشغيل بنقرة", description: "تختار المسار، تدخل مدخلاته، وتشغّله من مساحة العمل بعد تسجيل الدخول." },
  { icon: ListChecks, title: "شفافية الخطوات", description: "ترى مخرَج كل خطوة كما وصل، وتقرّر أنت ما تفعله به. المسار لا ينشر ولا ينفق." },
  { icon: Languages, title: "عربي أولاً", description: "الموجّهات والمخرجات بالعربية، ومكتوبة للسياق المصري." },
];

export default function WorkflowsPage() {
  return (
    <SeoLandingShell
      eyebrow={`${PATHS.length} مساراً جاهزاً`}
      title="مسارات العمل"
      description="بدلاً من تشغيل كل مساعد بمفرده، شغّل مساراً كاملاً من مساحة العمل: تدخل مدخلاته، وكل خطوة لمساعد متخصّص، ومخرَج كل خطوة يظهر لك."
      breadcrumbs={[{ label: "مسارات العمل" }]}
    >
      <SectionHeader
        eyebrow="الأركان الأربعة"
        title="لماذا المسارات أقوى من المساعدين الفرديين؟"
        description="أربع مزايا تحوّل العمل المتفرّق إلى منظومة متكاملة."
      />
      <section className="grid md:grid-cols-2 gap-5 mb-20">
        {PILLARS.map((p) => (
          <CalmCard
            key={p.title}
            icon={p.icon}
            title={p.title}
            description={p.description}
          />
        ))}
      </section>

      <SectionHeader
        title="مسارات شائعة"
        description={`${PATHS.length} مساراً، كل واحد خطوتان أو ثلاث. هذه القائمة مقروءة من مكتبة المسارات نفسها، فلا تسبق ما يستطيع المنتج تشغيله.`}
      />
      <section className="mb-20">
        <div className="grid md:grid-cols-2 gap-4">
          {PATHS.map((w) => (
            <div
              key={w.id}
              className="rounded-2xl bg-white/[0.03] border border-white/10 p-5 hover:border-cyan-500/30 transition-colors"
            >
              <div className="flex items-start justify-between mb-2 gap-3">
                <h3 className="text-lg font-semibold text-white leading-tight">{w.title}</h3>
                <span className="text-xs text-cyan-300 bg-cyan-500/10 px-2 py-1 rounded-lg whitespace-nowrap">
                  {w.steps} خطوات · {w.agents === 1 ? "مساعد واحد" : w.agents === 2 ? "مساعدان" : `${w.agents} مساعدين`}
                </span>
              </div>
              <p className="text-sm text-zinc-400 leading-relaxed">{w.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <SectionHeader title="مزايا المسارات" />
      <section className="mb-12">
        <ul className="space-y-3">
          <FeatureCheck>{`${PATHS.length} مساراً فقط، لا أكثر: القائمة تُقرأ من مكتبة المسارات، وأي رقم هنا يطابقها.`}</FeatureCheck>
          <FeatureCheck>كل مسار خطوتان أو ثلاث، كل خطوة لمساعد واحد، ومخرَج كل خطوة ظاهر لك.</FeatureCheck>
          <FeatureCheck>التشغيل من مساحة العمل بعد تسجيل الدخول، والمسار لا ينشر ولا ينفق شيئاً.</FeatureCheck>
          <FeatureCheck>المخرجات مسودات عربية تحتاج مراجعتك، وليست قرارات جاهزة للتنفيذ.</FeatureCheck>
          <FeatureCheck>غير موجود بعد: منشئ مسارات مخصّصة، جدولة تلقائية، محفّزات خارجية (Stripe أو Slack)، منطق شرطي، وسوق لمشاركة المسارات.</FeatureCheck>
        </ul>
      </section>
    </SeoLandingShell>
  );
}

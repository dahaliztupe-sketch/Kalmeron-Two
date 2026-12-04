import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Calculator, PieChart } from "lucide-react";
import { SeoLandingShell } from "@/components/seo/SeoLandingShell";
import { getDownloadableTemplates } from "@/src/lib/seo/templates";
import { sanitizeJsonLd } from "@/src/lib/security/safe-json-ld";
import { freeToolSchema, freeToolsBreadcrumbs } from "@/src/lib/seo/free-tools-schema";

export const metadata: Metadata = {
  title: "أدوات مجانية للمؤسسين — بدون تسجيل | كلميرون",
  description:
    "حاسبتان تعملان في متصفحك بلا حساب ولا بريد: كم شهرًا يبقى رصيدك، وكم سهمًا تفقد في الجولة القادمة. من كلميرون للمؤسسين المصريين.",
  alternates: { canonical: "/free-tools" },
};

const TOOLS = [
  {
    href: "/free-tools/cash-runway",
    icon: Calculator,
    title: "حاسبة السيولة",
    question: "كم شهرًا يبقى رصيدك قبل أن ينفد؟",
    detail:
      "ثلاثة أرقام: الرصيد، الدخل الشهري، المصروف الشهري. تعطيك المدة المتبقية وثلاث خطوات لإطالتها.",
  },
  {
    href: "/free-tools/equity-dilution",
    icon: PieChart,
    title: "حاسبة تخفيف الملكية",
    question: "كم سهمًا تفقد في الجولة القادمة؟",
    detail:
      "أربعة أرقام: أسهمك، إجمالي الأسهم، مبلغ الجولة، والتقييم قبلها. تعطيك سعر السهم والأسهم الجديدة ونسبتك بعد الجولة.",
  },
];

const JSON_LD = freeToolsBreadcrumbs([
  { name: "الرئيسية", path: "/" },
  { name: "الأدوات المجانية" },
]);

export default function FreeToolsPage() {
  return (
    <>
      <script
        type="application/ld+json"
        // nosemgrep: typescript.react.security.audit.react-dangerouslysetinnerhtml.react-dangerouslysetinnerhtml -- sanitizeJsonLd escapes the payload
        dangerouslySetInnerHTML={{ __html: sanitizeJsonLd(JSON_LD) }}
      />
        <SeoLandingShell
          eyebrow="أدوات مجانية"
          title="أدوات تعمل في متصفحك، بلا حساب"
          description="حاسبتان تكفيان لتعرف أين تقف ماليًا: مدة بقاء رصيدك، وحجم ما تفقده في الجولة. الأرقام لا تُرسل إلى أي خادم."
          breadcrumbs={[{ label: "الأدوات المجانية" }]}
          ctaHref="/auth/signup"
          ctaLabel="احفظ أرقامك في حسابك"
          secondaryCtaLabel="تصفّح القوالب"
          secondaryCtaHref="/templates"
        >
          <div className="grid md:grid-cols-2 gap-5 mb-12">
            {TOOLS.map((t) => {
              const Icon = t.icon;
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  className="group rounded-2xl bg-white/[0.03] border border-white/10 p-6 hover:bg-white/[0.06] hover:border-cyan-500/30 transition-all"
                >
                  <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-cyan-500/20 to-indigo-600/20 flex items-center justify-center mb-4">
                    <Icon className="w-5 h-5 text-cyan-300" />
                  </div>
                  <h2 className="text-xl font-bold text-white mb-2 group-hover:text-cyan-300">{t.title}</h2>
                  <p className="text-sm text-zinc-300 mb-3">{t.question}</p>
                  <p className="text-sm text-zinc-400 leading-7 mb-4">{t.detail}</p>
                  <span className="inline-flex items-center gap-2 text-sm text-cyan-300">
                    افتح الأداة <ArrowLeft className="w-4 h-4" />
                  </span>
                </Link>
              );
            })}
          </div>
    
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
            <h2 className="text-lg font-bold text-white mb-2">أو ابدأ من قالب جاهز</h2>
            <p className="text-sm text-zinc-400 leading-7">
              {getDownloadableTemplates().length} قالبًا يمكن تنزيلها الآن بلا تسجيل: Word، وMarkdown لـ Notion، وExcel بمعادلات
              حقيقية.{" "}
              <Link href="/templates" className="text-cyan-300 underline hover:text-cyan-200">
                تصفّح القوالب
              </Link>
            </p>
          </div>
        </SeoLandingShell>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { TEMPLATES } from "@/src/lib/seo/templates";
import { XLSX_TEMPLATE_SLUGS } from "@/src/lib/templates/xlsx";
import { SeoLandingShell } from "@/components/seo/SeoLandingShell";
import { FileText, Clock, Award, Download } from "lucide-react";

export const metadata: Metadata = {
  title: "مكتبة قوالب لرواد الأعمال | كلميرون",
  description:
    "25 قالبًا احترافيًا: خطط عمل، نماذج مالية، عقود قانونية، pitch decks، خطط تسويق، وأكثر. 23 منها جاهزة للتنزيل والتعديل الآن.",
  alternates: { canonical: "/templates" },
  openGraph: {
    title: "مكتبة قوالب لرواد الأعمال",
    description: "قوالب احترافية لكل احتياجاتك: مالية، قانون، تسويق، عمليات.",
    images: [{ url: "/api/og?title=مكتبة%20القوالب&type=templates" }],
  },
};

const CATEGORY_AR: Record<string, string> = {
  "business-plan": "خطط عمل",
  "financial-model": "نماذج مالية",
  "pitch-deck": "Pitch Decks",
  legal: "قانوني",
  marketing: "تسويق",
  sales: "مبيعات",
  hr: "موارد بشرية",
  operations: "عمليات",
};

const DIFFICULTY_AR: Record<string, string> = {
  beginner: "مبتدئ",
  intermediate: "متوسط",
  advanced: "متقدم",
};

export default function TemplatesIndexPage() {
  const grouped = TEMPLATES.reduce<Record<string, typeof TEMPLATES>>((acc, t) => {
    (acc[t.category] ||= []).push(t);
    return acc;
  }, {});

  const docxCount = TEMPLATES.filter((t) => t.format === 'docx').length;
  const notionCount = TEMPLATES.filter((t) => t.format === 'notion').length;
  const xlsxCount = TEMPLATES.filter(
    (t) => t.format === 'xlsx' && XLSX_TEMPLATE_SLUGS.includes(t.slug),
  ).length;

  return (
    <SeoLandingShell
      eyebrow={`${TEMPLATES.length} قالب احترافي`}
      title="مكتبة القوالب"
      description={`قوالب مكتوبة بالعربية. ${docxCount} منها تُنزَّل كملف Word، و${notionCount} كملف Markdown جاهز للاستيراد إلى Notion، و${xlsxCount} كملف Excel بمعادلات جاهزة، والباقي مخرَجه نص عربي تنسخه إلى أداتك. كل قالب يحتاج مراجعة قبل الاستخدام.`}
      breadcrumbs={[{ label: "القوالب" }]}
    >
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 mb-10 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-white font-semibold mb-1">قبل أن تنزّل أي قالب</div>
          <div className="text-sm text-zinc-400">
            أداتان مجانيتان بلا تسجيل: كم شهرًا يبقى رصيدك، وكم سهمًا تفقد في الجولة القادمة.
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/free-tools/cash-runway"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-white/15 text-white text-sm font-medium hover:bg-white/5 transition"
          >
            حاسبة السيولة
          </Link>
          <Link
            href="/free-tools/equity-dilution"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-white/15 text-white text-sm font-medium hover:bg-white/5 transition"
          >
            حاسبة تخفيف الملكية
          </Link>
        </div>
      </div>

      {Object.entries(grouped).map(([cat, items]) => (
        <section key={cat} className="mb-12">
          <h2 className="text-2xl font-bold text-white mb-6">{CATEGORY_AR[cat] || cat}</h2>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((t) => (
              <div key={t.slug}>
              <Link
                href={`/templates/${t.slug}`}
                className="group block rounded-2xl bg-white/[0.03] border border-white/10 p-5 hover:bg-white/[0.06] hover:border-cyan-500/30 transition-all"
              >
                <div className="flex items-start gap-3 mb-3">
                  <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-cyan-500/20 to-indigo-600/20 flex items-center justify-center">
                    <FileText className="w-5 h-5 text-cyan-400" />
                  </div>
                  <span className="text-[10px] tracking-wider text-zinc-400 mt-2">
                    المخرج المقترح {t.format.toUpperCase()}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-white mb-2 group-hover:text-cyan-300">
                  {t.titleAr}
                </h3>
                <p className="text-sm text-zinc-400 mb-4 line-clamp-2">{t.metaDescriptionAr}</p>
                <div className="flex items-center gap-3 text-xs text-zinc-400">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3" /> وقت مقترح {t.estimatedTimeMinutes} د
                  </span>
                  <span className="flex items-center gap-1">
                    <Award className="w-3 h-3" /> {DIFFICULTY_AR[t.difficulty]}
                  </span>
                </div>
              </Link>
              {(t.format === 'docx' ||
                t.format === 'notion' ||
                (t.format === 'xlsx' && XLSX_TEMPLATE_SLUGS.includes(t.slug))) && (
                <a
                  href={`/api/templates/${t.slug}/download`}
                  className="mt-2 inline-flex items-center gap-1 text-xs text-cyan-300 hover:text-cyan-200"
                >
                  <Download className="w-3 h-3" />{' '}
                  {t.format === 'docx'
                    ? 'نزّل الهيكل (Word)'
                    : t.format === 'notion'
                      ? 'نزّل الهيكل (Markdown)'
                      : 'نزّل النموذج (Excel)'}
                </a>
              )}
              </div>
            ))}
          </div>
        </section>
      ))}
    </SeoLandingShell>
  );
}

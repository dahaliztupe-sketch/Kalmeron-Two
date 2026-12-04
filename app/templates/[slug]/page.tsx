import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import {
  TEMPLATES,
  getTemplateBySlug,
  getAllTemplateSlugs,
} from "@/src/lib/seo/templates";
import { getExpertForAgentSlug } from "@/src/lib/seo/experts";
import { SeoLandingShell } from "@/components/seo/SeoLandingShell";
import { howToSchema, breadcrumbSchema } from "@/src/lib/seo/schema";
import { Clock, Award, FileText, Download, ArrowLeft } from "lucide-react";
import { sanitizeJsonLd } from "@/src/lib/security/safe-json-ld";
import { SITE_URL } from "@/src/lib/site";
import { XLSX_TEMPLATE_SLUGS } from "@/src/lib/templates/xlsx";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return getAllTemplateSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const t = getTemplateBySlug(slug);
  if (!t) return { title: "قالب غير موجود" };
  return {
    title: `${t.titleAr} | قالب`,
    description: t.metaDescriptionAr,
    keywords: t.keywords,
    alternates: { canonical: `/templates/${slug}` },
    openGraph: {
      title: t.titleAr,
      description: t.metaDescriptionAr,
      images: [{ url: `/api/og?title=${encodeURIComponent(t.titleAr)}&type=template` }],
    },
  };
}

const DIFFICULTY_AR: Record<string, string> = {
  beginner: "مبتدئ",
  intermediate: "متوسط",
  advanced: "متقدم",
};

export default async function TemplatePage({ params }: PageProps) {
  const { slug } = await params;
  const t = getTemplateBySlug(slug);
  if (!t) notFound();

  const related = TEMPLATES.filter((x) => x.slug !== slug && x.category === t.category).slice(0, 3);
  const agentExpert = getExpertForAgentSlug(t.agentSlug);

  const jsonLd = [
    howToSchema({
      name: t.titleAr,
      description: t.metaDescriptionAr,
      totalTimeMinutes: t.estimatedTimeMinutes,
      steps: t.sections,
    }),
    breadcrumbSchema([
      { name: "الرئيسية", url: `${SITE_URL}/` },
      { name: "القوالب", url: `${SITE_URL}/templates` },
      { name: t.titleAr, url: `${SITE_URL}/templates/${slug}` },
    ]),
  ];

  return (
    <>
      <script
        type="application/ld+json"
        // nosemgrep: typescript.react.security.audit.react-dangerouslysetinnerhtml.react-dangerouslysetinnerhtml -- safeJsonLd escapes </script and HTML entities; required for SEO JSON-LD per schema.org guidelines
        dangerouslySetInnerHTML={{ __html: sanitizeJsonLd(jsonLd) }}
      />
      <SeoLandingShell
        eyebrow={`دليل قالب · المخرج المقترح ${t.format.toUpperCase()} · ${DIFFICULTY_AR[t.difficulty]}`}
        title={t.titleAr}
        description={t.metaDescriptionAr}
        breadcrumbs={[
          { label: "القوالب", href: "/templates" },
          { label: t.titleAr },
        ]}
      >
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-12">
          <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4">
            <Clock className="w-5 h-5 text-cyan-400 mb-2" />
            <div className="text-xs text-zinc-400">المدة</div>
            <div className="text-lg font-semibold text-white">{t.estimatedTimeMinutes} دقيقة</div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4">
            <FileText className="w-5 h-5 text-indigo-400 mb-2" />
            <div className="text-xs text-zinc-400">المخرج المقترح</div>
            <div className="text-lg font-semibold text-white">{t.format.toUpperCase()}</div>
            <div className="text-[11px] text-zinc-500 mt-1">
              {t.format === 'docx' || t.format === 'notion' || (t.format === 'xlsx' && XLSX_TEMPLATE_SLUGS.includes(slug))
                ? 'هيكل جاهز للتعبئة'
                : 'لا يوجد ملف للتنزيل بعد'}
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4">
            <Award className="w-5 h-5 text-amber-400 mb-2" />
            <div className="text-xs text-zinc-400">المستوى</div>
            <div className="text-lg font-semibold text-white">{DIFFICULTY_AR[t.difficulty]}</div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4">
            <Download className="w-5 h-5 text-emerald-400 mb-2" />
            <div className="text-xs text-zinc-400">الأقسام</div>
            <div className="text-lg font-semibold text-white">{t.sections.length}</div>
          </div>
        </div>

        <section className="mb-12">
          <h2 className="text-3xl font-bold text-white mb-6">ما يحتويه القالب</h2>
          <div className="space-y-3">
            {t.sections.map((s, i) => (
              <div key={i} className="flex gap-4 rounded-xl bg-white/[0.03] border border-white/10 p-4">
                <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center text-white font-bold text-sm">
                  {i + 1}
                </div>
                <div>
                  <div className="text-base font-semibold text-white mb-1">{s.title}</div>
                  <div className="text-sm text-zinc-400">{s.description}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="mb-12">
          <h2 className="text-2xl font-bold text-white mb-4">ما يغطيه القالب (مسودة تحتاج مراجعتك)</h2>
          <ul className="space-y-2">
            {t.outcomes.map((o, i) => (
              <li key={i} className="text-zinc-300 flex gap-2">
                <span className="text-cyan-400">✓</span>
                {o}
              </li>
            ))}
          </ul>
        </section>

        <div className="rounded-2xl bg-gradient-to-br from-cyan-500/10 to-indigo-600/10 border border-cyan-500/20 p-8 text-center mb-12">
          <h3 className="text-2xl font-bold text-white mb-2">ابنِ نسخة من هذا القالب</h3>
          <p className="text-zinc-400 mb-6">
            محتوى القالب معروض في هذه الصفحة كاملًا لتنسخه وتستخدمه.
            {t.format === 'docx'
              ? ' ويمكنك تنزيل الهيكل كملف Word جاهز للتعبئة: كل قسم بعنوانه ووصف ما يحتويه وأسطر فارغة تكتب فيها.'
              : t.format === 'notion'
                ? ' ويمكنك تنزيل الهيكل كملف Markdown تستورده إلى Notion كصفحات بعناوينها ومهامها.'
                : t.format === 'xlsx' && XLSX_TEMPLATE_SLUGS.includes(slug)
                  ? ' ويمكنك تنزيل النموذج كملف Excel بمعادلات جاهزة: عدّل الافتراضات الملوّنة فيتحدّث النموذج كله.'
                  : ` ولا نُنتج ملف ${t.format.toUpperCase()} بعد، لكن الهيكل الكامل جاهز للتنزيل الآن كملف Markdown تفتحه في أي محرر أو تنقله إلى ${t.format === 'pptx' ? 'PowerPoint أو Google Slides' : 'الأداة التي تعمل فيها'}.`}
            {' '}
            {agentExpert ? (
              <>
                وسجّل الدخول لتستخدم{' '}
                <Link
                  href={`/ai-experts/${agentExpert.slug}`}
                  className="text-cyan-300 underline underline-offset-4 hover:text-cyan-200"
                >
                  {agentExpert.nameAr}
                </Link>{' '}
                في تخصيصه لشركتك.
              </>
            ) : (
              'وسجّل الدخول لتخصيصه لشركتك.'
            )}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              href={`/auth/signup?template=${slug}`}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 text-white font-medium hover:opacity-90 transition"
            >
              ابدأ الآن
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <a
              href={`/api/templates/${slug}/download`}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-white/15 text-white font-medium hover:bg-white/5 transition"
            >
              <Download className="w-4 h-4" />
              {t.format === 'docx'
                ? 'نزّل الهيكل (Word)'
                : t.format === 'notion'
                  ? 'نزّل الهيكل (Markdown)'
                  : t.format === 'xlsx' && XLSX_TEMPLATE_SLUGS.includes(slug)
                    ? 'نزّل النموذج (Excel)'
                    : 'نزّل الهيكل (Markdown)'}
            </a>
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 mb-12 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-white font-semibold mb-1">جرّب أداة مجانية بدون تسجيل</div>
            <div className="text-sm text-zinc-400">
              أداتان تعملان في المتصفح: كم شهرًا يبقى رصيدك، وكم سهمًا تفقد في الجولة القادمة. لا حساب ولا بريد.
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/free-tools/cash-runway"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-white/15 text-white text-sm font-medium hover:bg-white/5 transition"
            >
              حاسبة السيولة
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <Link
              href="/free-tools/equity-dilution"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-white/15 text-white text-sm font-medium hover:bg-white/5 transition"
            >
              حاسبة تخفيف الملكية
              <ArrowLeft className="w-4 h-4" />
            </Link>
          </div>
        </div>

        {related.length > 0 && (
          <section>
            <h2 className="text-2xl font-bold text-white mb-6">قوالب ذات صلة</h2>
            <div className="grid md:grid-cols-3 gap-4">
              {related.map((r) => (
                <Link
                  key={r.slug}
                  href={`/templates/${r.slug}`}
                  className="rounded-xl bg-white/[0.03] border border-white/10 p-5 hover:border-cyan-500/30 transition"
                >
                  <div className="text-sm font-semibold text-white mb-2">{r.titleAr}</div>
                  <div className="text-xs text-zinc-400">{r.estimatedTimeMinutes} دقيقة · المخرج المقترح {r.format.toUpperCase()}</div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </SeoLandingShell>
    </>
  );
}

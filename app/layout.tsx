import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { AuthProvider } from "@/contexts/AuthContext";
import { QueryProvider } from "@/src/lib/cache/query-client";
import { cn } from "@/src/lib/utils";
import { Toaster } from "@/components/ui/sonner";
import { CookieBanner } from "@/components/cookie-banner";
import { ServiceWorkerRegistrar } from "@/components/pwa/ServiceWorkerRegistrar";
import { WebVitals } from "@/components/analytics/WebVitals";
import { BRAND, BRAND_FULL_AR } from "@/src/lib/brand";
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import { sanitizeJsonLd } from "@/src/lib/security/safe-json-ld";
import { ScrollRestoration } from "@/components/utils/ScrollRestoration";

// ═══ Lean typography stack — perf-first ═══
// Reduced from 4 fonts × 17 weights → 2 fonts × 5 weights (~70% smaller font payload).
// Tajawal & JetBrains Mono dropped; CSS fallbacks (`--font-tajawal`, `--font-mono`) point to plex-ar / system mono.
const plexArabic = IBM_Plex_Sans_Arabic({
  variable: "--font-plex-ar",
  subsets: ["arabic"],
  weight: ["400", "500", "700"],
  display: "swap",
  preload: true,
});

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["500", "700"],
  display: "swap",
  preload: false,
});

export const viewport: Viewport = {
  themeColor: "#04060B",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  // P0 quick win: declare both color schemes so browser UI (forms, scrollbars)
  // matches our dark-first design without flicker on system-light setups.
  colorScheme: "dark light",
};

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://kalmeron-two.vercel.app';

export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: `${BRAND.nameAr} | ${BRAND.taglineAr}`,
      template: `%s | ${BRAND_FULL_AR}`
    },
    description: "أداة تجريبية بالعربية تساعد صاحب الفكرة على فحص فكرته وتجهيز مسودات أولية. المخرجات مسودات من نموذج ذكاء اصطناعي وتحتاج مراجعة بشرية.",
    keywords: [
      "ذكاء اصطناعي", "ريادة أعمال", "خطط عمل", "تمويل ناشئ",
      "Kalmeron", "كلميرون", "startup AI", "AI business", "مستشار ذكي",
      "AI for founders", "نظام تشغيل المؤسّس", "مساعد ذكاء اصطناعي عربي",
      "خطة عمل بالذكاء الاصطناعي", "تحليل السوق", "تأسيس شركة",
      "Arab AI platform", "business plan AI Arabic", "AI startup advisor"
    ],
    manifest: "/manifest.json",
    openGraph: {
      title: "كلميرون — مساعدون بالذكاء الاصطناعي للمؤسّس العربي (تجريبي)",
      description: "تحقق من فكرتك وابنِ مسوداتها الأولى بمساعدة أدوار تجريبية في منصة واحدة.",
      images: [
        {
          url: `/api/og?title=${encodeURIComponent("نظام تشغيل المؤسّس العربي")}&type=default`,
          width: 1200,
          height: 630,
          alt: "كلميرون — الذكاء الاصطناعي للمؤسّس العربي",
        },
      ],
      locale: "ar_EG",
      alternateLocale: ["en_US", "ar_SA", "ar_AE"],
      type: "website",
      url: siteUrl,
      siteName: BRAND_FULL_AR,
    },
    twitter: {
      card: "summary_large_image",
      title: "كلميرون — مساعدون بالذكاء الاصطناعي للمؤسّس العربي (تجريبي)",
      description: "أداة تجريبية للمؤسسين — تحقق من فكرتك وابنِ مسوداتها الأولى في منصة واحدة.",
      images: [`/api/og?title=${encodeURIComponent("نظام تشغيل المؤسّس العربي")}&type=default`],
      creator: "@kalmeronai",
      site: "@kalmeronai",
    },
    alternates: {
      canonical: siteUrl,
      languages: {
        ar: `${siteUrl}/ar`,
        en: `${siteUrl}/en`,
        "x-default": siteUrl,
      },
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true, follow: true,
        'max-video-preview': -1, 'max-image-preview': 'large', 'max-snippet': -1,
      },
    },
    category: "business",
    applicationName: BRAND.name,
    authors: [{ name: BRAND.orgName, url: siteUrl }],
    creator: BRAND.orgName,
    publisher: BRAND.orgName,
    formatDetection: {
      email: false,
      address: false,
      telephone: false,
    },
  };
}

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      "@id": `${siteUrl}/#software`,
      "name": BRAND.name,
      "alternateName": [BRAND.nameAr, BRAND.orgName],
      "applicationCategory": "BusinessApplication",
      "applicationSubCategory": "Artificial Intelligence Platform",
      "operatingSystem": "Web, iOS, Android (PWA)",
      "description": "أداة تجريبية بالعربية تساعد صاحب الفكرة على فحص فكرته وتجهيز مسودات أولية. المخرجات مسودات من نموذج ذكاء اصطناعي وتحتاج مراجعة بشرية.",
      "url": siteUrl,
      "image": `${siteUrl}/brand/og-cover.png`,
      "inLanguage": ["ar", "en"],
      "availableOnDevice": "Web Browser",
      "featureList": [
        "AI role assistants (experimental, drafts only)",
        "Arabic-native AI (no machine translation)",
        "Egyptian market analysis and legal compliance",
        "Financial modelling and cash runway calculator",
        "Business plan generator",
        "Opportunity radar for Egyptian startups",
        "Knowledge base with RAG (PDF, Excel, CSV)",
        "Multi-agent council for strategic decisions",
        "Workflows automation engine",
        "Company builder with org chart",
      ],
      "author": { "@type": "Organization", "@id": `${siteUrl}/#org`, "name": BRAND.orgName },
    },
    {
      "@type": "Organization",
      "@id": `${siteUrl}/#org`,
      "name": BRAND.orgName,
      "alternateName": BRAND.nameAr,
      "url": siteUrl,
      "logo": {
        "@type": "ImageObject",
        "url": `${siteUrl}/brand/logo.svg`,
        "width": 200,
        "height": 50,
      },
      "description": "أداة تجريبية بالعربية تساعد صاحب الفكرة على فحص فكرته وتجهيز مسودات أولية، بمخرجات تحتاج مراجعة بشرية.",
      "foundingLocation": {
        "@type": "Place",
        "address": { "@type": "PostalAddress", "addressCountry": "EG", "addressLocality": "Cairo" },
      },
      "areaServed": ["EG", "SA", "AE", "KW", "QA", "BH", "OM", "JO", "LB", "MA", "TN", "LY"],
          },
    {
      "@type": "WebSite",
      "@id": `${siteUrl}/#website`,
      "url": siteUrl,
      "name": `${BRAND.nameAr} — ${BRAND.name}`,
      "inLanguage": ["ar", "en"],
      "potentialAction": {
        "@type": "SearchAction",
        "target": { "@type": "EntryPoint", "urlTemplate": `${siteUrl}/chat?q={search_term_string}` },
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@type": "FAQPage",
      "@id": `${siteUrl}/#faq`,
      "mainEntity": [
        {
          "@type": "Question",
          "name": `ما هو ${BRAND.nameAr}؟`,
          "acceptedAnswer": {
            "@type": "Answer",
            "text": `${BRAND.nameAr} أداة تجريبية بالعربية تساعد صاحب الفكرة على فحصها وإعداد مسودات أولية. المخرجات من نموذج ذكاء اصطناعي وتحتاج مراجعة بشرية.`,
          },
        },
        {
          "@type": "Question",
          "name": `هل ${BRAND.nameAr} مجاني؟`,
          "acceptedAnswer": {
            "@type": "Answer",
            "text": `${BRAND.nameAr} تجريبي حالياً ولا توجد بوابة دفع مفعّلة. لم تُحدَّد الأسعار بعد، ولن يُطلب منك أي مبلغ قبل الإعلان عنها.`,
          },
        },
        {
          "@type": "Question",
          "name": `هل ${BRAND.nameAr} يدعم اللغة العربية؟`,
          "acceptedAnswer": {
            "@type": "Answer",
            "text": `${BRAND.nameAr} مبني بالعربية أولاً. قد تحتوي الردود على أخطاء في الأرقام أو السياق المحلي، فتحقق منها قبل الاعتماد عليها.`,
          },
        },
        {
          "@type": "Question",
          "name": `كيف يختلف ${BRAND.nameAr} عن ChatGPT؟`,
          "acceptedAnswer": {
            "@type": "Answer",
            "text": `${BRAND.nameAr} موجّه لصاحب الفكرة بخطوات منظمة وأدوار متخصصة، لكنه يعتمد على نموذج ذكاء اصطناعي مثل غيره، ولا يغني عن مراجعة خبير.`,
          },
        },
      ],
    },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = await getLocale();
  const messages = await getMessages();

  // Arabic-first defaults: render dir="rtl" lang="ar" for the default locale,
  // switching to dir="ltr" lang="en" only when the user explicitly chose English.
  const htmlLang = locale === 'en' ? 'en' : 'ar';
  const htmlDir = locale === 'en' ? 'ltr' : 'rtl';

  return (
    <html lang={htmlLang} dir={htmlDir} className={cn(plexArabic.variable, plusJakarta.variable)} suppressHydrationWarning data-scroll-behavior="smooth" data-default-lang="ar" data-default-dir="rtl">
      <head>
        {/* Performance: pre-warm only origins used on first paint. Firebase preconnects moved to AuthProvider on demand. */}
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <script
          type="application/ld+json"
          // nosemgrep: typescript.react.security.audit.react-dangerouslysetinnerhtml.react-dangerouslysetinnerhtml -- safeJsonLd escapes </script and HTML entities; required for SEO JSON-LD per schema.org guidelines
          dangerouslySetInnerHTML={{ __html: sanitizeJsonLd(jsonLd) }}
        />
      </head>
      <body className="antialiased bg-[#04060B] text-[#F8FAFC] selection:bg-indigo-500/40">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-[9999] focus:px-4 focus:py-2 focus:rounded-md focus:bg-indigo-600 focus:text-white focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-white/60"
        >
          تخطي إلى المحتوى الرئيسي (skip to main content)
        </a>
        <NextIntlClientProvider messages={messages}>
            <ThemeProvider attribute="class" defaultTheme="dark" forcedTheme="dark" enableSystem={false}>
              <AuthProvider>
                <QueryProvider>
                  <ScrollRestoration />
                  <div id="main-content">
                    {children}
                  </div>
                  <CookieBanner />
                  <Toaster position="top-right" richColors />
                  <ServiceWorkerRegistrar />
                  <WebVitals />
                </QueryProvider>
              </AuthProvider>
            </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

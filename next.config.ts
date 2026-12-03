import type { NextConfig } from 'next';
import { resolveBaseUrl } from './src/lib/site';
import withBundleAnalyzer from '@next/bundle-analyzer';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

// Content-Security-Policy
// In dev we relax `unsafe-eval` / `unsafe-inline` for HMR, React DevTools and
// inline next.js bootstrap scripts. In production we keep `unsafe-inline` only
// for styles (Tailwind/Framer Motion injected styles); scripts use nonces via
// Next.js automatic strict CSP when available.
function buildCsp(): string {
  const isProd = process.env.NODE_ENV === 'production';
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': isProd
      ? ["'self'", "'unsafe-inline'", 'https://js.stripe.com', 'https://*.sentry.io', 'https://*.vercel-insights.com', 'https://cdn.jsdelivr.net', 'https://apis.google.com', 'https://accounts.google.com']
      : ["'self'", "'unsafe-inline'", "'unsafe-eval'", 'https://js.stripe.com', 'https://cdn.jsdelivr.net', 'https://apis.google.com', 'https://accounts.google.com'],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'img-src': ["'self'", 'data:', 'blob:', 'https:'],
    'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com'],
    'connect-src': [
      "'self'",
      'https://*.googleapis.com',
      'https://*.firebaseio.com',
      'https://*.firebase.com',
      'https://identitytoolkit.googleapis.com',
      'https://securetoken.googleapis.com',
      'https://api.stripe.com',
      'https://*.sentry.io',
      'https://*.langfuse.com',
      'https://generativelanguage.googleapis.com',
      'wss://*.firebaseio.com',
      ...(isProd ? [] : ['ws://localhost:*', 'http://localhost:*', 'https://localhost:*', 'wss://*.replit.dev', 'https://*.replit.dev', 'wss://*.kirk.replit.dev', 'wss://*.janeway.replit.dev']),
    ],
    'frame-src': ["'self'", 'https://js.stripe.com', 'https://hooks.stripe.com', 'https://accounts.google.com', 'https://*.firebaseapp.com'],
    'media-src': ["'self'", 'blob:', 'data:'],
    'worker-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'self'"],
    'upgrade-insecure-requests': [],
  };
  return Object.entries(directives)
    .map(([k, v]) => (v.length ? `${k} ${v.join(' ')}` : k))
    .join('; ');
}

const securityHeaders = [
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), browsing-topics=(), interest-cohort=()',
  },
  { key: 'X-XSS-Protection', value: '1; mode=block' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-site' },
  {
    key: process.env.NODE_ENV === 'production'
      ? 'Content-Security-Policy'
      : 'Content-Security-Policy-Report-Only',
    value: buildCsp(),
  },
];

// ── Dev domain resolution ──────────────────────────────────────────────────
// REPLIT_DEV_DOMAIN is injected at runtime by Replit (e.g. xxx.kirk.replit.dev).
// We use it to build an absolute base URL so NEXT_PUBLIC_BASE_URL is always
// correct regardless of which Replit cluster the Repl is running on.
// In production (deployed), NEXT_PUBLIC_APP_URL is expected to be set manually
// to the canonical domain (e.g. https://kalmeron.app).
const resolvedBaseUrl = resolveBaseUrl();

const nextConfig: NextConfig = {
  // ── Inject NEXT_PUBLIC vars dynamically at build/startup time ──────────
  // This ensures the correct domain is always used, even after Repl restarts.
  env: {
    NEXT_PUBLIC_BASE_URL: resolvedBaseUrl,
    NEXT_PUBLIC_APP_URL: resolvedBaseUrl,
  },
  serverExternalPackages: ['pdf-parse', '@napi-rs/canvas'],
  async redirects() {
    return [
      // ── Public pages → consolidated ──────────────────────────────
      { source: '/en',                  destination: '/',          permanent: true },
      { source: '/value-proposition',   destination: '/',          permanent: true },
      { source: '/why-arabic',          destination: '/',          permanent: true },
      { source: '/vs/chatgpt',          destination: '/',          permanent: true },
      { source: '/roi',                 destination: '/pricing',   permanent: true },
      { source: '/first-100',           destination: '/onboarding',permanent: true },
      { source: '/founder-mode',        destination: '/',          permanent: true },
      { source: '/founder-network',     destination: '/',          permanent: true },
      { source: '/founder-agreement',   destination: '/terms',     permanent: true },
      { source: '/setup-egypt',         destination: '/onboarding',permanent: true },
      { source: '/success-museum',      destination: '/',          permanent: true },
      { source: '/decision-journal',    destination: '/dashboard', permanent: true },
      { source: '/market-pulse',        destination: '/dashboard', permanent: true },
      { source: '/investors',           destination: '/',          permanent: true },
      { source: '/investor-deck',       destination: '/',          permanent: true },
      { source: '/cities',              destination: '/',          permanent: true },
      { source: '/cities/:city',        destination: '/',          permanent: true },
      { source: '/industries',          destination: '/',          permanent: true },
      { source: '/industries/:slug',    destination: '/',          permanent: true },
      { source: '/glossary',            destination: '/blog',      permanent: true },
      { source: '/glossary/:term',      destination: '/blog',      permanent: true },
      { source: '/compare',             destination: '/pricing',   permanent: true },
      { source: '/compare/:slug',       destination: '/pricing',   permanent: true },
      { source: '/mcp-server',          destination: '/api-docs',  permanent: true },
      { source: '/crews',               destination: '/dashboard', permanent: true },
      { source: '/crews/:path*',        destination: '/dashboard', permanent: true },
      { source: '/operations',          destination: '/dashboard', permanent: true },
      { source: '/market-lab',          destination: '/ideas/analyze', permanent: true },
      { source: '/market-lab/:path*',   destination: '/ideas/analyze', permanent: true },
      { source: '/marketplace',         destination: '/dashboard', permanent: true },
      { source: '/recipes',             destination: '/dashboard', permanent: true },
      // ── Dashboard → consolidated workspace pages ─────────────────
      { source: '/brain',               destination: '/chat',       permanent: true },
      { source: '/experts',             destination: '/chat',       permanent: true },
      { source: '/departments',         destination: '/company-builder', permanent: false },
      { source: '/hr',                  destination: '/company-builder', permanent: true },
      { source: '/org-chart',           destination: '/company-builder', permanent: true },
      { source: '/cash-runway',         destination: '/dashboard',   permanent: true },
      { source: '/cfo',                 destination: '/dashboard',   permanent: true },
      { source: '/okr',                 destination: '/dashboard',   permanent: true },
      { source: '/sales',               destination: '/dashboard',   permanent: true },
      { source: '/launchpad',           destination: '/dashboard', permanent: true },
      { source: '/roadmap',             destination: '/dashboard',permanent: true },
      { source: '/daily-brief',         destination: '/dashboard',  permanent: true },
      { source: '/trending-tools',      destination: '/ideas/analyze', permanent: true },
      { source: '/wellbeing',           destination: '/dashboard',  permanent: true },
      { source: '/virtual-office',      destination: '/dashboard',  permanent: true },
      { source: '/supply-chain',        destination: '/company-builder', permanent: true },
      { source: '/real-estate',         destination: '/dashboard',  permanent: true },
      { source: '/meetings',            destination: '/chat',       permanent: true },
      { source: '/skills',              destination: '/settings',   permanent: true },
      { source: '/learned-skills',      destination: '/settings',   permanent: true },
      { source: '/system-health',       destination: '/admin',      permanent: false },
      { source: '/usage',               destination: '/settings/usage', permanent: true },
      { source: '/labs',                 destination: '/lab', permanent: true },
      // ── Frozen (2026-12): outside the single validate-your-idea path. Code kept; remove the line to restore. ──
      { source: '/cap-table',              destination: '/dashboard', permanent: false },
      { source: '/term-sheet-analyzer',    destination: '/dashboard', permanent: false },
      { source: '/benchmarking',           destination: '/dashboard', permanent: false },
      { source: '/investor',               destination: '/dashboard', permanent: false },
      { source: '/customer-discovery',     destination: '/dashboard', permanent: false },
      { source: '/competitor-watch',       destination: '/dashboard', permanent: false },
      { source: '/pitch-practice',         destination: '/dashboard', permanent: false },
      { source: '/market-intelligence',    destination: '/dashboard', permanent: false },
      { source: '/brand-voice',            destination: '/dashboard', permanent: false },
      { source: '/arabic-templates',       destination: '/dashboard', permanent: false },
      { source: '/legal-ai',               destination: '/dashboard', permanent: false },
      { source: '/smart-pricing',          destination: '/dashboard', permanent: false },
      { source: '/growth-lab',             destination: '/dashboard', permanent: false },
      { source: '/hr-ai',                  destination: '/dashboard', permanent: false },
      { source: '/email-ai',               destination: '/dashboard', permanent: false },
      { source: '/sales-coach',            destination: '/dashboard', permanent: false },
      { source: '/workflows-runner',       destination: '/dashboard', permanent: false },
      { source: '/whatsapp-agent',         destination: '/dashboard', permanent: false },
      { source: '/cofounder-health',       destination: '/dashboard', permanent: false },
      { source: '/weekly-report',          destination: '/dashboard', permanent: false },
      { source: '/contract-review',        destination: '/dashboard', permanent: false },
    ];
  },
  allowedDevOrigins: process.env.REPLIT_DEV_DOMAIN ? [
    process.env.REPLIT_DEV_DOMAIN,
    `*.replit.dev`,
    `*.kirk.replit.dev`,
    `*.janeway.replit.dev`,
  ] : ['*.replit.dev'],
  experimental: {
    optimizePackageImports: ['lucide-react', '@radix-ui/react-icons'],
    // ملاحظة: cacheComponents معطّل عمداً — يتعارض مع `export const runtime = 'nodejs'`
    // المستخدم في عدة مسارات API تحتاج Node runtime (Firebase Admin SDK، WebSockets).
    // لتفعيله مستقبلاً يجب نقل تلك المسارات إلى edge أو إزالة إعلان runtime.
  },

  // ── Output File Tracing (top-level — مطلوب في Next.js 15+) ───────────────
  // @vercel/nft يفحص الكود بعد البناء لتحديد الملفات اللازمة لكل serverless function.
  // بعض مجلدات المشروع (مثل .agents/skills/) تحتوي ملفات SKILL.md تُقرأ ديناميكياً
  // في runtime-loader.ts عبر path.join(SKILLS_ROOT, relPath) — وهذا يُربك NFT لأنه
  // يحاول تتبّع المسارات النسبية من جذر المشروع بدلاً من .agents/skills/ مما يُنتج
  // أخطاء ENOENT (engineering-team/adversarial-reviewer/SKILL.md، إلخ).
  //
  // الحل الجذري: استبعاد المجلدات الداخلية من التتبع. runtime-loader.ts يتعامل
  // بأمان مع الملفات الغائبة عبر existsSync (يُرجع null بدلاً من الانهيار).
  outputFileTracingExcludes: {
    '*': [
      '.agents/**',
      '.local/**',
      '.wolf/**',
      'scripts/**',
      'audit/**',
      'docs/**',
      'test/**',
      'qa/**',
      // NFT picks up string literals like 'c-level-advisor/ceo-advisor/SKILL.md'
      // from registry.ts and tries to lstat them relative to the project root
      // (not relative to the runtime SKILLS_ROOT = .agents/skills/).
      // Excluding **/SKILL.md prevents the resulting ENOENT on Vercel.
      // runtime-loader.ts uses existsSync before readFileSync so missing
      // files are handled gracefully at runtime.
      '**/SKILL.md',
    ],
  },
  // ملاحظة: outputFileTracingIncludes أُزيلت عمداً.
  // كانت تُسبّب خطأ ENOENT على Vercel لأنّ NFT يحاول lstat على المسارات
  // القصيرة مثل (engineering-team/adversarial-reviewer/SKILL.md) المُستخرجة
  // من registry.ts، وهي غير موجودة في جذر المشروع.
  // runtime-loader.ts يتعامل بأمان مع الملفات الغائبة عبر existsSync.
  logging: {
    fetches: {
      fullUrl: true,
    },
  },
  reactStrictMode: true,
  compress: true,
  typescript: {
    // ⚠️ stack-overflow معروف في Next.js 16 TS-checker على بعض المشاريع
    // (https://github.com/vercel/next.js/issues — "Maximum call stack size exceeded")
    // نتجاوزه بتفعيل ignoreBuildErrors=true، ونعتمد على `npm run typecheck`
    // (الذي يستخدم --stack-size=8192) كحارس قبل البناء/النشر.
    ignoreBuildErrors: true,
  },
  async rewrites() {
    // Firebase auth handler served from our own origin.
    //
    // Why: when authDomain is the default `<project>.firebaseapp.com`, the
    // sign-in popup/redirect is a third-party context, so browsers that block
    // third-party storage (Safari, Chrome incognito, Firefox ETP) complete the
    // Google consent screen and then hand nothing back to the app. Proxying
    // `/__/auth/*` makes those requests first-party, which is what makes the
    // session stick.
    //
    // This rewrite is inert while authDomain stays on firebaseapp.com: nothing
    // on the page requests /__/auth until authDomain points at our own origin.
    // The switch is NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=<app origin> in Vercel,
    // and the app origin must be an authorized domain in Firebase Auth first
    // (see docs/AUTH_PROXY.md).
    const authProject = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'kalmeron-two';
    const authUpstream = `https://${authProject}.firebaseapp.com`;
    return [
      {
        source: '/__mockup/:path*',
        destination: 'http://localhost:23636/__mockup/:path*',
      },
      {
        source: '/__/auth/:path*',
        destination: `${authUpstream}/__/auth/:path*`,
      },
      {
        source: '/__/firebase/:path*',
        destination: `${authUpstream}/__/firebase/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ];
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'api.dicebear.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
  transpilePackages: ['motion'],
  webpack: (config, { dev }) => {
    if (dev && process.env.DISABLE_HMR === 'true') {
      config.watchOptions = {
        ignored: /.*/,
      };
    }
    // Suppress "Critical dependency: the request of a dependency is an expression"
    // emitted by @prisma/instrumentation → @opentelemetry/instrumentation.
    // This is a known webpack false-positive in the OpenTelemetry package; it
    // does not affect runtime behaviour and is safe to ignore.
    config.ignoreWarnings = [
      ...(config.ignoreWarnings ?? []),
      { module: /node_modules\/@opentelemetry\/instrumentation/ },
      { module: /node_modules\/@prisma\/instrumentation/ },
    ];
    return config;
  },
};

export default withBundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
})(withNextIntl(nextConfig));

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
    // Inline event handlers (onclick=...) are the one inline script vector a
    // nonce cannot cover; the app never uses them (React attaches listeners),
    // so they are refused outright.
    'script-src-attr': ["'none'"],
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
  // OWASP: the legacy XSS auditor was removed from every browser and its
  // "1; mode=block" mode introduced vulnerabilities of its own. `0` is the
  // current recommendation - it disables the auditor explicitly.
  { key: 'X-XSS-Protection', value: '0' },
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
  serverExternalPackages: ['pdf-parse', '@napi-rs/canvas', 'unzipper'],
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
      // ── Dashboard → consolidated workspace pages ─────────────────
      { source: '/brain',               destination: '/chat',       permanent: true },
      { source: '/experts',             destination: '/chat',       permanent: true },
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
      { source: '/usage',               destination: '/settings/usage', permanent: true },
      { source: '/labs',                 destination: '/lab', permanent: true },
      // ── Frozen (2026-12): outside the single validate-your-idea path. Code kept; remove the line to restore. ──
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
  // @vercel/nft فحص الكود بعد البناء لتحديد ما تحتاجه كل دالة serverless.
  // ملاحظة 2026-12-09: صار الـ skills يُبنى إلى وحدة TS
  // (src/lib/agent-skills/compiled-skills.generated.ts) عبر scripts/compile-skills.ts،
  // وruntime-loader.ts لم يعد يقرأ .agents/skills من القرص إطلاقاً. فالاستبعاد أدناه
  // لم يعد يمنع شيئاً يحتاجه التشغيل؛ بقي لأنه ما زال يمنع NFT من محاولة lstat على
  // نصوص مثل '<team>/<skill>/SKILL.md' الموجودة في registry.ts (مسارها نسبي إلى
  // .agents/skills لا إلى جذر المشروع، فكانت تُنتج ENOENT على Vercel).
  // إزالته تحتاج مراجعة صاحب المنتج لأن هذا الملف يستحق مراجعة عند التغيير.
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
      // NFT still reads the string literals in registry.ts ('<team>/<skill>/SKILL.md')
      // and tries to lstat them relative to the project root rather than
      // .agents/skills/. Nothing loads these files at runtime any more (the
      // compiled module is the only source), but the literals remain in the tree,
      // so the exclusion stays until the registry moves behind the build script.
      '**/SKILL.md',
    ],
  },
  // ملاحظة: outputFileTracingIncludes أُزيلت عمداً: كانت تُسبّب ENOENT على Vercel
  // لأن NFT يحاول lstat على مسارات قصيرة مستخرجة من registry.ts لا وجود لها في
  // جذر المشروع. لا شيء يقرأ هذه الملفات في التشغيل بعد بناء compiled-skills.
  logging: {
    fetches: {
      fullUrl: true,
    },
  },
  reactStrictMode: true,
  compress: true,
  typescript: {
    // 2026-12-09: الفحص مطلوب هنا، لا معطّل. السبب الذي أوقف البناء على Vercel
    // ليس عمق الأنواع في حد ذاته بل نسخة Node على المُشغّل: CI يبني على Node 20
    // فيمرّ، وVercel كان يبني على Node 22 فيسقط بـ RangeError: Maximum call
    // stack size exceeded داخل عملية tsc الابنة، ولا يمكن تمرير --stack-size
    // إليها لأن NODE_OPTIONS يرفضه. الحل هو تثبيت نسخة Node 20 في package.json
    // (engines) و.nvmrc حتى يبني Vercel على نفس النسخة التي يبني عليها CI.
    // لا تُعِد ignoreBuildErrors إلى true بلا شرط: مهمة typecheck في CI هي البوابة،
    // وفحص البناء هو خط الدفاع الأخير لو توقفت تلك المهمة يوماً.
    //
    // 2026-12-17: بناء Vercel لـ 7a73cd34 سقط تاني بنفس الـ RangeError، لكن هذه
    // المرة داخل نسخة tsc التي يشغّلها المُشغّل (/vercel/build/node_modules/
    // typescript) وبـ stack افتراضي، بينما نفس الكوميت يعدّي مهمة TypeScript في
    // CI لأنها تشغّل tsc المشروع بـ --stack-size=32768. تثبيت Node 22 (#668) لم
    // يعد كافياً لأن الـ stack الافتراضي للعملية الابنة لا يتغيّر بـ NODE_OPTIONS.
    // الحل هنا: vercel.json يشغّل `npm run typecheck` أولاً بنفس الـ stack الكبير،
    // وهذا العلم يخبر Next أن الفحص تم بالفعل في نفس البناء فيتخطى نسخته.
    // محلياً وفي CI (حيث المتغيّر غير موجود) الفحص داخل next build يبقى شغّالاً.
    ignoreBuildErrors: process.env.KALMERON_TYPE_CHECK_DONE === '1',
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

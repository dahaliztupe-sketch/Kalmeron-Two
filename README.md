<div align="center">

<img src="public/brand/kalmeron-mark.svg" alt="Kalmeron AI" width="80" height="80" />

# كلميرون · Kalmeron

### نظام تشغيل المؤسّس العربي بالذكاء الاصطناعي
**The AI Operating System for Arabic-Speaking Founders**

<br/>

[![CI](https://github.com/dahaliztupe-sketch/Kalmeron-Two/actions/workflows/ci.yml/badge.svg)](https://github.com/dahaliztupe-sketch/Kalmeron-Two/actions/workflows/ci.yml)
[![CodeQL](https://github.com/dahaliztupe-sketch/Kalmeron-Two/actions/workflows/codeql.yml/badge.svg)](https://github.com/dahaliztupe-sketch/Kalmeron-Two/actions/workflows/codeql.yml)
[![Security](https://github.com/dahaliztupe-sketch/Kalmeron-Two/actions/workflows/security.yml/badge.svg)](https://github.com/dahaliztupe-sketch/Kalmeron-Two/actions/workflows/security.yml)
[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/dahaliztupe-sketch/Kalmeron-Two/badge)](https://securityscorecards.dev/viewer/?uri=github.com/dahaliztupe-sketch/Kalmeron-Two)

[![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=next.js&logoColor=white)](https://nextjs.org)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind-4.x-38B2AC?logo=tailwind-css)](https://tailwindcss.com)
[![Gemini 2.5](https://img.shields.io/badge/Google-Gemini_2.5-4285F4?logo=google)](https://ai.google.dev)
[![Firebase](https://img.shields.io/badge/Firebase-12-FFCA28?logo=firebase&logoColor=black)](https://firebase.google.com)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

<br/>

[🇪🇬 بالعربية](#-بالعربية) · [🌍 English](#-english) · [🚀 Quick Start](#-quick-start) · [📐 Architecture](#-architecture) · [🤝 Contributing](#-contributing)

</div>

> **Project status (9 Dec 2026): development is paused.** The owner stopped work on this project on
> 9 December 2026. What is live, what is only built, how to run it, what was decided and what is
> still open are all in [`docs/FINAL_STATE.md`](docs/FINAL_STATE.md) - read that first. In short: the
> chat and Google sign-in work in production, the credit wallet is the only gate, and payments are
> not live because no merchant credential exists. The code and documentation were built AI-assisted
> and reviewed through pull requests with green CI; they were not hand-written from scratch.
>
> **حالة المشروع (٩ ديسمبر ٢٠٢٦): التطوير متوقّف.** أوقف صاحب المشروع العمل عليه في ٩ ديسمبر ٢٠٢٦.
> ما يعمل فعلاً، وما هو مبنيّ فقط، وكيف تشغّله، وما اتُّخذ من قرارات وما بقي مفتوحاً، كل ذلك في
> [`docs/FINAL_STATE.md`](docs/FINAL_STATE.md) — ابدأ منه. باختصار: الدردشة وتسجيل الدخول بجوجل
> يعملان في الإنتاج، والمحفظة هي البوابة الوحيدة، والدفع غير مفعّل لعدم وجود بيانات تاجر. الكود
> والتوثيق بُنيا بمساعدة أدوات الذكاء الاصطناعي ورُوجعا عبر طلبات سحب باختبارات خضراء.

---

## 🇪🇬 بالعربية

**كلميرون** هو مقرّ عمليات ذكي مصمم خصيصاً للمؤسّسين العرب. بدلاً من إنفاق آلاف الجنيهات شهرياً على مستشار مالي، محامٍ، ومحلّل سوق — يعمل لديك **٦٢ تعريف مساعد** في السجل كفريق مؤسّس متكامل، بالعربية الأصيلة، على مدار الساعة.

### ما الذي يميّز كلميرون؟

| الميزة | التفاصيل |
|--------|----------|
| 🤖 **٦٢ تعريف مساعد** | مالي، قانوني، تسويق، منتج، عمليات، سوق، استراتيجية (الجودة لكل مساعد غير مُقيَّمة بشكل مستقل) |
| 🇪🇬 **عربية أصيلة + لهجة مصرية** | دعم كامل RTL، خطوط IBM Plex Sans Arabic + Plus Jakarta Sans |
| ⚖️ **محرك قانوني مصري** | قاعدة بيانات للتشريعات والأحكام والنماذج القانونية |
| 🧮 **حاسبة Egypt Calc** | ضريبة دخل، قيمة مضافة، تأمينات اجتماعية مصرية |
| 📄 **معالجة PDF عربي** | استخراج، تلخيص، توقيع رقمي، تقارير بالعربية |
| 🔍 **بحث دلالي متعدد اللغات** | embeddings محلية سريعة بدون اتصال خارجي |
| 💳 **مدفوعات مدمجة** | Fawry للسوق المصري + Stripe للسوق العالمي (الكود جاهز ويعمل بعد ضبط مفاتيح التاجر) |
| 🛡️ **فحوص أمان في CI** | CodeQL، OSV-Scanner، Gitleaks، dependency-review، lockfile-lint |
| 📊 **مراقبة (تحتاج ضبط مفاتيح)** | Sentry + Langfuse + OpenTelemetry |

---

## 🌍 English

**Kalmeron** is an early-stage AI operations hub purpose-built for Arabic-speaking founders. Instead of paying thousands per month for separate advisors, you get **62 AI agent definitions** in the registry, 55 of them with their own prompt folder (the number is what the code contains; quality per agent is not independently evaluated) — in fluent Modern Standard Arabic and Egyptian dialect, on demand.

### Core Features

- **62 specialized AI agent definitions** — finance, legal, marketing, product, ops, market research, and strategy
- **Arabic-first design** — full RTL, IBM Plex Sans Arabic, optical refinements for Arabic typography
- **Egyptian legal corpus** — searchable database of laws, rulings, and contract templates
- **Egypt Calc** — income tax, VAT, and social insurance calculator tuned for Egyptian law
- **Arabic PDF pipeline** — extract, summarize, sign, and generate reports natively in Arabic
- **Multilingual semantic search** — local embeddings with no external round-trips
- **Integrated payments** — Fawry (Egypt) + Stripe (global), code-complete and gated behind merchant keys
- **Security scanning in CI** — CodeQL, OSV-Scanner, Gitleaks, dependency-review, lockfile-lint
- **Observability (needs keys configured)** — Sentry error tracking, Langfuse LLM tracing, OpenTelemetry metrics

---

## 📐 Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│         Next.js 16 (App Router) · React 19 · Tailwind CSS 4        │
│  ─────────────────────────────────────────────────────────────────  │
│  next-intl (ar/en) · Motion · Shadcn UI · Radix Primitives  │
│  LangGraph · Vercel AI SDK 7 · Google Gemini 2.5 Flash             │
│  Firebase Auth + Firestore + Storage · TanStack Query · Sentry      │
└──────────────┬──────────────────────────────────────┬──────────────┘
               │  Internal HTTP (localhost)            │
       ┌───────┴────────┐                    ┌────────┴───────┐
       │  PDF Worker    │                    │  Embeddings    │
       │  FastAPI :8000 │                    │  Worker :8099  │
       └───────┬────────┘                    └────────┬───────┘
               │                                      │
       ┌───────┴────────┐                    ┌────────┴───────┐
       │  Egypt Calc    │                    │  LLM Judge     │
       │  FastAPI :8008 │                    │  FastAPI :8080 │
       └────────────────┘                    └────────────────┘
```

### Tech Stack

| Layer | Technologies |
|-------|-------------|
| **Frontend** | Next.js 16, React 19, TypeScript 5.9, Tailwind CSS 4, Shadcn UI |
| **AI / Agents** | Google Gemini 2.5 (via Vercel AI SDK 7), LangGraph |
| **Backend** | Next.js API Routes, FastAPI microservices (Python 3.12), Temporal |
| **Database** | Firebase Firestore (app data); DuckDB only inside the data-warehouse service |
| **Payments** | Fawry (Egypt), Stripe (international) |
| **Observability** | Sentry and Langfuse (configs present, need keys) |
| **Security** | CodeQL, OSV-Scanner, Gitleaks, dependency-review, lockfile-lint |
| **Testing** | Vitest, Playwright, promptfoo, Kitab Bench (Arabic LLM eval) |

---

## 🚀 Quick Start

### Prerequisites

- Node.js ≥ 20
- Python 3.12 (for microservices)
- npm ≥ 10

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/dahaliztupe-sketch/Kalmeron-Two.git
cd Kalmeron-Two

# 2. Install Node.js dependencies
npm install

# 3. Configure environment variables
cp .env.example .env.local
# Fill in: GEMINI_API_KEY, Firebase config, Fawry/Stripe keys, etc.

# 4. Start the application
npm run dev                   # Next.js on http://localhost:5000
```

### Running the Full Stack (optional microservices)

```bash
npm run pdf-worker:dev        # PDF processing service  → :8000
npm run egypt-calc:dev        # Egyptian tax calculator  → :8008
npm run llm-judge:dev         # LLM quality judge        → :8080
npm run embeddings-worker:dev # Embeddings service        → :8099
```

> **On Replit:** all five services start automatically via the Project workflow.

### Required Environment Variables

| Variable | Description |
|----------|-------------|
| `GEMINI_API_KEY` | Google AI Studio API key |
| `NEXT_PUBLIC_FIREBASE_*` | Firebase project config (6 vars) |
| `FIREBASE_SERVICE_ACCOUNT_KEY` | Firebase Admin SDK JSON (base64) |
| `OPENROUTER_API_KEY` | OpenRouter fallback models |
| `STRIPE_SECRET_KEY` | Stripe payments (optional) |
| `FAWRY_MERCHANT_CODE` | Fawry Egypt payments (optional) |

---

## 🧪 Quality Gates

All checks run automatically on every push via GitHub Actions.

```bash
npm run typecheck    # TypeScript strict mode
npm run lint         # ESLint (Next.js + security rules)
npm test             # Unit tests (Vitest)
npm run test:e2e     # End-to-end tests (Playwright)
npm run eval         # LLM evaluation suite (promptfoo)
npm run audit:fast   # QA audit runner (security, auth, frontend, a11y, i18n)
node scripts/check-audit.mjs audit-report.json  # npm audit gate
```

### CI Pipeline

| Check | Tool | Trigger |
|-------|------|---------|
| TypeScript | `tsc --noEmit` | push, PR |
| Lint | ESLint | push, PR |
| Unit tests | Vitest | push, PR |
| E2E tests | Playwright | push, PR |
| SAST | CodeQL | push, PR |
| Dependency audit | OSV-Scanner + dependency-review | push, PR |
| Lockfile lint | lockfile-lint | push, PR |
| Secret scan | Gitleaks | push |
| Dependency updates | Dependabot | weekly |

---

## 📁 Project Structure

```
.
├── app/                    # Next.js App Router pages & API routes
│   ├── (dashboard)/        # Authenticated app shell
│   ├── api/                # API routes (AI, billing, cron, auth)
│   └── auth/               # Login, signup, passkeys
├── components/             # Shared React components (Shadcn-based)
│   ├── brand/              # Logo, brand mark, animated mark
│   ├── landing/            # Marketing page sections
│   ├── layout/             # AppShell, Sidebar, Footer, MobileNav
│   └── ui/                 # Primitive components (buttons, cards…)
├── contexts/               # React contexts (auth, theme, locale)
├── hooks/                  # Reusable React hooks
├── i18n/                   # next-intl configuration
├── messages/               # Locale bundles (ar.json, en.json)
├── services/               # Python FastAPI microservices
│   ├── pdf-worker/         # Arabic PDF extraction & generation
│   ├── egypt-calc/         # Egyptian tax & financial calculator
│   ├── llm-judge/          # LLM output quality evaluation
│   └── embeddings-worker/  # Multilingual embedding service
├── src/
│   ├── ai/agents/          # 62 specialized AI agent definitions
│   ├── lib/                # Core domain logic & utilities
│   └── components/         # Domain-specific components
├── public/brand/           # Logo SVGs, favicons, OG images
├── test/                   # Vitest unit tests + LLM eval harness
├── e2e/                    # Playwright end-to-end tests
├── qa/                     # Manual QA smoke harness
├── scripts/                # CI utilities (audit gate, codegen…)
└── docs/                   # Architecture decisions & runbooks
```

---

## 🔌 API structure and error codes

Every endpoint is one route file at `app/api/<feature>/route.ts` — 160 of them, one folder per feature (`billing`, `chat`, `council`, `workspaces`, `actions`, `admin`, `cron`, …). There is no single API layer: each route owns its auth, validation and error shape, and four shared helpers do most of the work.

| Helper | Where | What it does |
|---|---|---|
| `guardedRoute` | `src/lib/security/route-guard.ts` | Bearer Firebase ID token or API key → `AuthedRequest`, zod body validation, rate limit, plan guard; turns a thrown `HTTPError` into Problem+JSON |
| `cronAuthorized` | `src/lib/security/cron-auth.ts` | `CRON_SECRET` check for the `cron/*` routes |
| `requirePlatformAdmin` | `src/lib/security/require-admin.ts` | platform-admin gate for `admin/*` |
| `internalError` / `failureRef` | `src/lib/http/internal-error.ts` | the 500: `{ error: 'internal_error', ref }`, with the real reason in the log under the same `ref` |

Two envelopes coexist, and a client has to handle both: **Problem+JSON** (`{ type, title, status, code, detail? }`, RFC 9457, spec in `docs/openapi.yaml`) from routes wrapped by `guardedRoute`, and `{ error: '<code>', message? }` from routes that answer directly.

Codes standardized in this pass, each with a test:

| Code | Status | Meaning |
|---|---|---|
| `internal_error` + `ref` | 500 | Something failed on our side. `ref` is the log line; the reason is never in the response. |
| `request_failed` | 400 | The request was refused before anything ran. |
| `forbidden` | 403 | Authenticated, not allowed. |
| `not_a_member` | 403 | Not a member of the workspace. |
| `service_unavailable` | 503 | Firestore or a provider is down. |
| `input_too_large` | 413 | Body over the per-route cap; carries `maxBytes`. |
| `invalid_plan` | 400 | Plan id is not one of the published plans. |
| `action_not_found` | 400 | Action id does not exist for this user. |
| `already_<status>` | 400 | The action is already in that state (`already_done`, …). |
| `agent_failed` + `errorRef` | stream event | One agent in a council stream failed; the rest of the stream continues. |

The rule behind the table: **a response never carries a Firestore or provider message.** Those messages name collections, indexes, projects, keys, and sometimes parts of the request — useless to the user, useful to anyone mapping what sits underneath. The user gets a code; the operator gets the `ref` and the log line.

Older routes still answer their own strings (`unauthorized`, `invalid_json`, `auth_required`, …). This table is what was standardized, not a registry of every code in the codebase. When reporting a failure to a user, quote the `ref`, never the `error` string.

---

## 🔐 Security

Security is a first-class concern. If you discover a vulnerability, please follow our [Security Policy](SECURITY.md) and report it **privately** — do not open a public issue.

Our automated security pipeline runs on every push:

- **CodeQL** — semantic analysis for JavaScript/TypeScript
- **OSV-Scanner** — open-source vulnerability database
- **Gitleaks** — secret scanning (API keys, credentials)
- **dependency-review** — blocks new vulnerable dependencies in PRs
- **lockfile-lint** — package-lock integrity and registry checks

Not wired up yet, though earlier drafts of this file listed them: Semgrep, Trivy, Lighthouse CI, OpenSSF Scorecard in CI.

---

## 🤝 Contributing

Contributions are welcome from everyone — developers, founders, and AI agents alike! Please read the relevant documents before contributing:

| Document | Description |
|---|---|
| [AGENTS.md](AGENTS.md) | **Start here** if you're an AI agent (Replit, Cursor, Codex…) |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Commit conventions, test requirements, PR process |
| [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | Community standards & Arabic community values |
| [SECURITY.md](SECURITY.md) | How to report vulnerabilities responsibly |

### Development Workflow

```bash
# 1. Create a feature branch
git checkout -b feat/your-feature

# 2. Scaffold a new feature (optional)
node scripts/scaffold-feature.mjs <name>

# 3. Make changes, then verify everything passes
npm run typecheck   # 0 TypeScript errors
npm run lint        # 0 ESLint errors
npm run test        # All tests pass

# 4. Submit a pull request
# → All CI checks must pass before merge
# → Commit messages must follow Conventional Commits
```

### Areas for Contribution

| Area | How to Help |
|---|---|
| 🌐 **Translations** | Improve Arabic/English in `messages/` |
| 🤖 **AI Agents** | Add or improve agents in `src/ai/agents/` — [open an issue first](https://github.com/dahaliztupe-sketch/Kalmeron-Two/issues/new?template=ai_agent_request.yml) |
| 🧪 **Tests** | Expand Playwright e2e or Vitest unit coverage |
| 📚 **Docs** | Improve runbooks in `docs/` or Architecture Decision Records |
| 🐛 **Bug Fixes** | See [open bugs](https://github.com/dahaliztupe-sketch/Kalmeron-Two/issues?q=is%3Aissue+is%3Aopen+label%3Abug) |
| ✨ **Features** | See [feature requests](https://github.com/dahaliztupe-sketch/Kalmeron-Two/issues?q=is%3Aissue+is%3Aopen+label%3Aenhancement) |

---

## 💬 Community

<div align="center">

| | |
|---|---|
| [🐛 Report a Bug](https://github.com/dahaliztupe-sketch/Kalmeron-Two/issues/new?template=bug_report.yml) | [✨ Request a Feature](https://github.com/dahaliztupe-sketch/Kalmeron-Two/issues/new?template=feature_request.yml) |
| [🤖 Request an AI Agent](https://github.com/dahaliztupe-sketch/Kalmeron-Two/issues/new?template=ai_agent_request.yml) | [💡 Share an Idea](https://github.com/dahaliztupe-sketch/Kalmeron-Two/issues/new?template=feature_request.yml) |
| [❓ Ask a Question](https://github.com/dahaliztupe-sketch/Kalmeron-Two/issues/new) | [🔐 Report a Vulnerability](https://github.com/dahaliztupe-sketch/Kalmeron-Two/security/advisories/new) |

</div>

---

## 📜 License

Licensed under the **Apache License 2.0** — see the [LICENSE](LICENSE) file for details.

---

<div align="center">

صُنع بـ ♥ في مصر 🇪🇬 · Built with love for Arabic-speaking founders

[![Code of Conduct](https://img.shields.io/badge/Contributor_Covenant-2.1-4baaaa.svg)](CODE_OF_CONDUCT.md)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![Good First Issues](https://img.shields.io/github/issues/dahaliztupe-sketch/Kalmeron-Two/good-first-issue)](https://github.com/dahaliztupe-sketch/Kalmeron-Two/issues?q=is%3Aopen+is%3Aissue+label%3A%22good-first-issue%22)

</div>

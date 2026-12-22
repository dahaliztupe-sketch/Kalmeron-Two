# AGENTS.md — دستور العمل لوكلاء الذكاء الاصطناعي على «كلميرون»

> **هذا ملف ملزم.** كل وكيل يعمل على هذا المستودع — Replit Agent، Cursor، Windsurf، Codex CLI، Claude Code، Cline، Aider — مُلزَم بقراءته **قبل** أيّ تعديل.
> دراسة Princeton (2026) أظهرت أن وجود `AGENTS.md` يُقلّص وقت التشغيل ‎28.6%‎ واستهلاك الرموز ‎16.6%‎ مقارنةً بالعمل بدون عقد توجيهي.

---

## 0. نظرة عامة على المشروع

- **الاسم:** Kalmeron AI (`ai-studio-applet`).
- **المنتج:** مقرّ عمليّات ذكي للشركات الناشئة العربية — 62 تعريف وكيل متخصص في السجل (55 منها بمجلد prompt خاص) — العدد ما يحتويه الكود، وجودة كل وكيل غير مقيّمة مستقلًا بعد.
- **الجمهور:** مؤسّسو شركات في مصر والسعودية والإمارات (واجهة عربية، RTL، IBM Plex Sans Arabic + Plus Jakarta Sans).
- **الحالة:** تجريبي حي على kalmeron-two.vercel.app بلا عملاء موثقين؛ الدردشة ودخول جوجل والمحفظة تعمل، والدفع والبريد وواتساب غير مفعّلة (503 بلا مفاتيح). ~1,430 اختبار Vitest موثقة في المستودع. لا تقدّمه كمنتج مكتمل أو مدفوع.

## 1. التقنيات المُعتمدة (لا تستبدلها بدون ADR)

| الطبقة | التقنية | لماذا |
|---|---|---|
| Framework | **Next.js 16** (App Router, Server Components) | RSC + RTL + i18n |
| Lang | **TypeScript 5.7** (`strict: true`, `noImplicitAny: true`) | إلزامي |
| Runtime | Node.js 20 (مسارات API) + Edge (مسارات public) | مختلط |
| DB | **Firebase / Firestore** + Admin SDK | راجع `docs/decisions/0001-use-firestore-over-mongodb.md` |
| Auth | Firebase Auth (Google + Email + Phone OTP) | `contexts/AuthContext.tsx` |
| Cache | TanStack Query 5 + persistQueryClient | `hooks/`, `app/(dashboard)/**` |
| Style | Tailwind 4 + shadcn/ui + Base UI | `app/globals.css` |
| State | React Context + TanStack Query (لا Redux) | — |
| AI | `@ai-sdk/google` (Gemini 2.5)، `@google/genai`، LangGraph | `src/ai/` |
| Payments | Stripe + Fawry | `app/api/billing/`, `app/api/webhooks/stripe/` |
| Observability | Sentry + Langfuse + OpenTelemetry + pino | `instrumentation.ts`, `sentry.*.config.ts` |
| Sidecars | 4 خدمات Python FastAPI (PDF, Egypt-Calc, LLM-Judge, Embeddings) | `services/` |
| i18n | `next-intl@4` (ar افتراضي، en) | `i18n/`, `messages/` |
| Tests | Vitest 4 + Playwright + `@firebase/rules-unit-testing` | `test/`, `e2e/` |

> **ممنوع** إدخال: Redux، Yarn، Webpack مباشرةً، MongoDB، Prisma، tRPC، أيّ ORM، أيّ Babel plugin. لو احتجتها فعلاً، اكتب ADR في `docs/decisions/` أوّلاً.

## 2. أوامر البناء والاختبار (إلزامي تشغيلها قبل التسليم)

```bash
# المدير الافتراضي = npm (ليس pnpm رغم ما قد يقترحه أي وكيل)
npm install                # تثبيت الاعتماديّات
npm run dev                # Next.js على المنفذ 5000 (host 0.0.0.0)
npm run typecheck          # tsc --noEmit (مع stack-size=8192 لتفادي SO)
npm run lint               # ESLint 9 (Next config + react-hooks)
npm run build              # next build للإنتاج
npm run test               # Vitest unit + integration
npm run test:rules         # قواعد Firestore (rules-unit-testing)
npm run test:e2e           # Playwright (يحتاج المنفذ 5000)
npm run lint:lexicon       # فحص المعجم العربي (انظر scripts/lexicon-lint.ts)
```

**Sidecars (Python):**
```bash
npm run pdf-worker:dev          # 8000
npm run egypt-calc:dev          # 8008
npm run llm-judge:dev           # 8080
npm run embeddings-worker:dev   # 8099
```

**Definition of Done لأيّ PR:**
1. `npm run typecheck` → 0 errors.
2. `npm run lint` → 0 errors (warnings مقبولة موقّتاً).
3. `npm run test` → كل الاختبارات تمرّ.
4. لو غيّرت `firestore.rules` → `npm run test:rules` يمرّ.
5. لو لمست UI → سجّل لقطة شاشة ووصف التغيير في `replit.md`.

## 3. قواعد TypeScript

- `strict: true` و `noImplicitAny: true` مُفعَّلان في `tsconfig.json`. **لا تُعطّلهما.**
- ممنوع إضافة `as any` جديدة في `src/`, `app/`, `lib/`, `components/`. ESLint يُحذّر تلقائياً.
- استثناءات الـ `any` المسموح بها (مُعرّفة في `eslint.config.mjs`):
  - `src/lib/firebase-admin.ts` — يحوي `@ts-nocheck` لتجاوز types المُولّدة.
  - ملفّات `*.test.ts(x)`, `test/**`, `e2e/**`.
- استخدم `zod` لكلّ مُدخل من المستخدم/الشبكة (موجود سلفاً، انظر `app/api/**`).
- استخدم `unknown` بدل `any` عند التعامل مع payloads خارجيّة.
- تجنّب type assertions بدون runtime check؛ استخدم type guards (`isFoo(x): x is Foo`).

## 4. قواعد Next.js 16

- App Router فقط — لا تُنشئ ملفّات في `pages/`.
- React Server Components افتراضي. أضف `"use client"` فقط حين تحتاج state/effects/browser APIs.
- لا تُحرّك مسار API من Node إلى Edge قبل التحقّق من أنّه لا يستخدم `firebase-admin` أو `pdf-parse` (راجع `serverExternalPackages` في `next.config.ts`).
- استخدم `next/dynamic` مع `ssr: false` للمكوّنات الثقيلة الـ client-only (انظر `app/page.tsx` → `HomeBelowFold`).
- استخدم `next/image` لكل صورة (يفرضه ESLint).
- استخدم `next/font` للخطوط فقط (IBM Plex Sans Arabic + Plus Jakarta Sans مُحمّلة في `app/layout.tsx`).
- التوثيق المُدمَج للـ Next.js متاح محلّياً في `node_modules/next/dist/docs/`. **ارجع إليه قبل سؤال الإنترنت** عند أيّ غموض في App Router/Server Actions/Caching.

## 5. قواعد الأمان (إلزاميّة)

1. **`firestore.rules` مُغلَق افتراضياً** بـ `allow read, write: if false;` كقاعدة fallback. أيّ collection جديدة تحتاج قاعدة صريحة. **ممنوع منعاً باتّاً** كتابة `if true` حتّى مؤقّتاً.
2. **عمليّات الإدارة عبر Admin SDK فقط** (members, billing, cost ledger, deletion queue). الكلاينت لا يقدر يعدّل أيّ منها.
3. **CSP صارم** في `next.config.ts` (script-src, connect-src, frame-src...). أيّ نطاق خارجي جديد يحتاج تعديل CSP **+ سبب موثَّق في PR**.
4. **HSTS + COOP + Permissions-Policy** نشطة. لا تُلغها.
5. **Webhooks موقَّعة:** Stripe + Fawry + SendGrid + Resend. لا تقبل webhook بدون التحقّق من التوقيع.
6. **Rate limiting:** كل API endpoint يحتاج rate limit — `src/lib/rate-limit.ts`.
7. **Prompt Injection:** كل سياق RAG يمرّ بـ `src/ai/safety/sanitize-context.ts` (وفق نمط ClawGuard). **لا تُغذِّ user input مباشرةً** للـ system prompt.
8. **PII:** لا تسجّل في `pino` أو Sentry: emails كاملة، أرقام هواتف، `idToken`، أو محتوى محادثات. استخدم `redact` (مُهيَّأ سلفاً).
9. **Secrets:** لا تكتب `process.env.X` في كود client-side؛ استخدم `NEXT_PUBLIC_*` للعامّ فقط، والباقي server-only.
10. **Dependencies:** `npm audit` يُشغَّل في CI. أيّ عيب High/Critical يحجب الـ merge.

## 6. قواعد البيانات (Firestore)

- **كل query تحتاج `.limit()`** صريح. أيّ query بدون limit = قنبلة موقوتة (تكلفة + cold read).
- استخدم `where('userId', '==', uid)` لكل document يخصّ مستخدماً (تفرضه القواعد).
- استخدم composite indexes — انظر `firestore.indexes.json`.
- لكل collection جديدة أضف TTL إذا كانت بيانات مؤقّتة (sessions, OTP, idempotency keys).
- استخدم `FieldValue.increment()` بدل read-modify-write لتفادي race conditions في العدّادات.

## 7. ملفّات/مجلّدات حسّاسة — لا تلمسها بدون إذن صريح من المستخدم

| المسار | السبب |
|---|---|
| `firestore.rules` | تغيير خاطئ = اختراق فوري |
| `firestore.indexes.json` | يُدار عبر CI/CD |
| `src/lib/firebase-admin.ts` | bootstrap حسّاس |
| `app/api/webhooks/**` | توقيعات + state machines ماليّة |
| `app/api/billing/**` | تدفّقات نقد |
| `vercel.json`, `.replit`, `next.config.ts` | يحتاج مراجعة بشريّة |
| `services/cloudbuild.yaml`, `services/railway.json` | بنية تحتيّة |
| `.github/workflows/**` | CI/CD secrets |
| `sentry.*.config.ts`, `instrumentation.ts` | observability |
| `replit.md` | ذاكرة المشروع — **حدّثها لكن لا تحذف منها** |

## 8. حوكمة الوكلاء (Agent Governance)

ارجع إلى `docs/archive/AGENT_GOVERNANCE.md` لتفاصيل تطبيق Microsoft Agent Governance Toolkit (أبريل 2026) ومخاطر OWASP العشر للوكلاء على وكلائنا الـ 16. أهم القواعد:

- كل وكيل لازم يكون له **System Card** في `docs/agents/<agent>.md` (مُتَّبِع `_TEMPLATE.md`).
- أدوات الوكيل (`tools`) تمرّ عبر **plan-guard** (`src/ai/safety/plan-guard.ts`) قبل التنفيذ.
- أيّ أداة عالية المخاطر (`risk: 'critical' | 'high'`) تحتاج موافقة بشريّة عبر `agent-governance.ts`.
- كل output يُسجَّل في Langfuse مع trace كامل (إجباري).

## 9. توجيهيّات إضافيّة لكل وكيل AI

- **اقرأ `replit.md` قبل أيّ تعديل.** يحوي تاريخ القرارات + ما تمّ تجربته وفشل.
- **اقرأ `docs/decisions/` قبل تغيير قرار معماري.**
- **اقرأ `docs/THREAT_MODEL.md` قبل أيّ تغيير في الأمن/الصلاحيّات.**
- **ادعم العربية + RTL في كل UI.** لو أضفت نص hard-coded إنجليزي في component يستخدمه عميل عربي = bug.
- **لا تُولّد نصّاً بـ `Math.random()` في JSX/render.** انظر القاعدة في `replit.md`.
- **لا تُنشئ ملفّات `.md` تلقائيّاً** (README, OVERVIEW, إلخ) ما لم يطلب المستخدم. حدّث `replit.md` بدلاً من ذلك.
- **لا تستخدم emojis في الكود/الكوميتس** ما لم يطلب المستخدم.
- **عند وجود شكّ:** اقرأ، اسأل، ثمّ نفّذ. لا تخمّن.

## 10. كيف تضيف وكيلاً جديداً

راجع `SKILL.md` (في الجذر) — يحوي خطوات تفصيليّة من الفكرة إلى الإنتاج.

### 10.1 Agent Skills المثبّتة (مرجع للوكلاء البرمجيين)

> هذه ملفات `SKILL.md` خارجيّة مُثبّتة عبر `npx skills add` وموثّقة في `skills-lock.json`.
> **مهم:** هذه المهارات تُوجّه **الوكلاء البرمجيّين** (Replit Agent، Cursor، Claude Code…) أثناء كتابة/صيانة كود كلميرون — وليست تعليمات للوكلاء الـ16 وقت التشغيل.
> الموقع: `.agents/skills/<skill-name>/SKILL.md`. أعد القراءة عند بدء أيّ مهمّة في النطاق المعني.

| المهارة | المصدر | متى تُستدعى |
|---|---|---|
| `firebase-basics` | google/skills | أيّ تعديل على Firestore، Auth، Storage، Functions |
| `gemini-api` | google/skills | أيّ كود يستخدم `@google/genai` أو `@ai-sdk/google` |
| `cloud-run-basics` | google/skills | عند نشر/تكوين خدمات Python sidecar |
| `google-cloud-waf-security` | google/skills | مراجعات أمنيّة، IAM، حماية البيانات |
| `google-cloud-waf-reliability` | google/skills | تصميم الموثوقيّة، SLO، تحمّل الأعطال |
| `google-cloud-waf-cost-optimization` | google/skills | مراقبة تكلفة Gemini/Firestore، تحسين الموارد |
| `vercel-react-best-practices` | vercel-labs/agent-skills | كتابة/مراجعة RSC، data fetching، bundle |
| `vercel-composition-patterns` | vercel-labs/agent-skills | تصميم مكوّنات قابلة لإعادة الاستخدام (compound, render-props) |
| `web-design-guidelines` | vercel-labs/agent-skills | تدقيق UI: accessibility، UX، responsive |
| `frontend-design-review` | microsoft/agent-skills | مراجعات PR للواجهة، فحص نظام التصميم |
| `continual-learning` | microsoft/agent-skills | بناء حلقات تعلّم/ذاكرة للوكلاء |
| `mcp-builder` | anthropics/skills | بناء MCP server (مثل `app/mcp-server/`) |
| `skill-creator` | anthropics/skills | إنشاء/تحسين مهارة جديدة محلّيّة |
| `kalmeron-ui-polish` | local | تحسين واجهات كلميرون العربية أولاً قبل التسليم |
| `kalmeron-agent-builder` | local | إضافة أو توسيع وكيل جديد من الفكرة حتى الربط |
| `web-design-guidelines` | local | مراجعة UX/UI للواجهات العربية أولاً |
| `vercel-react-best-practices` | local | أفضل ممارسات React وRSC |
| `vercel-composition-patterns` | local | أنماط التركيب للمكوّنات القابلة لإعادة الاستخدام |
| `ui-ux-pro-max` | local | تحسينات واجهات عالية الجودة |
| `tailwind-design-system` | local | نظام تصميم Tailwind موحّد |
| `seo-audit` | local | تدقيق SEO للصفحات |
| `shadcn-ui` | local | مكوّنات shadcn/ui |
| `product-skills` | local | مهارات المنتج والتصميم والبحث |
| `mcp-builder` | local | بناء MCP server والربط |
| `frontend-design-review` | local | مراجعات الواجهة ونظام التصميم |
| `frontend-design` | local | تصميم الواجهات الأمامية |
| `firebase-basics` | local | Firestore وAuth وStorage |
| `gemini-api` | local | تكامل Gemini API |
| `google-cloud-waf-security` | local | مراجعات أمنية وIAM |
| `google-cloud-waf-reliability` | local | الموثوقية والتحمّل |
| `google-cloud-waf-cost-optimization` | local | تحسين تكلفة الموارد |
| `cloud-run-basics` | local | أساسيات Cloud Run |
| `continual-learning` | local | حلقات التعلّم والذاكرة |
| `find-skills` | local | اكتشاف المهارات المناسبة |
| `free-tool-strategy` | local | استراتيجية الأدوات المجانية |
| `finance-skills` | local | مهارات المالية والتحليل |
| `c-level-advisor` | local | مهارات القيادة التنفيذية |
| `business-growth-skills` | local | النمو، المبيعات، والإيرادات |
| `audit-website` | local | تدقيق المواقع |

**أوامر إدارة المهارات:**
```bash
npx skills list                     # عرض المثبّت
npx skills add <owner>/<repo> --agent replit --skill <name> -y
npx skills update -p -y             # تحديث المهارات داخل المشروع
npx skills remove <name> -a replit  # إزالة
```

### 10.2 Runtime Agent-Skills (مهارات وقت التشغيل للوكلاء الـ16)

> هذه مهارات تُحقن **داخل الـ system prompt** للوكلاء أثناء عملهم — تكمّل دورة التعلّم الذاتيّ (`LearnedSkill`) بمعرفة بذريّة (Bootstrap) من خبراء المجال.

**البنية:**
- **التسجيل** — `src/lib/agent-skills/registry.ts`: خريطة `agentName → SKILL.md[]`.
- **المُحمّل** — `src/lib/agent-skills/runtime-loader.ts`: يقرأ frontmatter ويُنسّق الإضافة (مع cache).
- **الحقن** — `src/lib/observability/agent-instrumentation.ts`: `instrumentAgent` يدمج البذريّ + المُتعلَّم تلقائيّاً قبل تنفيذ الوكيل.
- **القراءة داخل الوكيل** — `getCurrentLearnedSkillsAddon()` (نفس الواجهة الموجودة).

**الخريطة الحاليّة (8 وكلاء + 28 مهارة بذريّة):**

| الوكيل | المهارات البذريّة |
|---|---|
| `cfo_agent` | cfo-advisor, financial-analyst, business-investment-advisor, saas-metrics-coach |
| `idea_validator` | ceo-advisor, product-discovery, product-strategist, challenge, stress-test |
| `plan_builder` | ceo-advisor, cfo-advisor, product-strategist, revenue-operations, strategic-alignment |
| `mistake_shield` | challenge, stress-test, postmortem, hard-call, scenario-war-room |
| `success_museum` | competitive-intel, competitive-teardown, postmortem |
| `opportunity_radar` | sales-engineer, intl-expansion, ma-playbook |
| `legal_guide` | contract-and-proposal-writer, ciso-advisor |
| `persona_generator` / `interview_simulator` | ux-researcher-designer, product-discovery |
| `customer_support` | customer-success-manager |

**كيف تضيف/تعدّل:**
1. ثبّت أيّ pack جديد عبر `npx skills add … --agent replit`.
2. أضف مسار `SKILL.md` إلى الوكيل المناسب في `registry.ts`.
3. أعد التشغيل — `clearSkillsCache()` متوفّرة للاختبار.

**فحص سريع:** `npx tsx scripts/test-skills.mjs` يطبع المهارات المُحمَّلة لكلّ وكيل.

## 11. خريطة Harness Engineering (مرجع سريع)

كل آليّة سلامة لها مكان واحد في الكود — راجع `docs/archive/HARNESS.md` للجدول الكامل. أهم النقاط:

- **حلقات تحقّق**: `test/eval/`, `services/llm-judge/`, `.github/workflows/eval.yml` (بوّابة ≥ 0.80 pass-rate)، `vitest.config.ts` (عتبات تغطية).
- **Tracing**: `src/lib/logger.ts` (pino + redact) + `X-Request-ID` يمرّ من `route-guard` إلى Sentry/Langfuse/audit.
- **Task Path Collapse**: استخدم `createStepBudget({ max, label })` من `src/lib/security/max-step-guard.ts` في أي LangGraph loop.
- **Cost Runaway**: استدعِ `enforceBudget(workspaceId)` من `src/lib/billing/budget-guard.ts` قبل أي stream طويل.
- **API Errors**: ارمِ `HTTPError` (أو فروعها) من `src/lib/security/api-error.ts` بدل JSON يدوي. `guardedRoute` يحوّلها لـ Problem+JSON تلقائياً.
- **UI Errors**: لفّ widgets الحسّاسة بـ `<ErrorBoundary>` من `components/ui/ErrorBoundary.tsx`.
- **Memory Crisis**: مرّر سجلّ الحوار عبر `compactHistory` من `src/lib/memory/compress-context.ts` قبل تمريره للنموذج.
- **Conventional Commits**: راجع `CONTRIBUTING.md` + `scripts/check-commit-message.mjs`.
- **Feature Scaffolding**: `node scripts/scaffold-feature.mjs <name>`.

---

**آخر مراجعة:** 2026-04-25 · **المسؤول:** Principal Platform Architect · **الإصدار:** 1.1

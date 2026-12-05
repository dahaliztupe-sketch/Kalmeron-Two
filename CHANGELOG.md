# Kalmeron — Changelog

All notable changes to the public-facing product. Internal-only refactors are
omitted unless they affect a user. The most recent release is at the top.

---

## غير منشور (على main، بانتظار النشر)

- صفحة «خططي المحفوظة»: قبلها كان الرابط يظهر مرة واحدة عند الحفظ، ولو ضاع مفيش طريقة
  ترجع للخطة غير إنك تفتكر الرابط. الصفحة تعرض خططك المحفوظة بروابطها وتسمح بحذف الخطة
  وإيقاف رابطها، وفي صفحة التحقق رابط «كل خططك المحفوظة» بعد الحفظ.
- تبويب الإشعارات يقول الحقيقة: الاختيارات تُحفظ، لكن لا يوجد إرسال تسويقي ولا ملخص
  أسبوعي بعد، ولا كود يقرأ هذه التفضيلات عند الإرسال. إشعارات الخدمة مثل تحذير المدرج
  المالي قد تُرسل بغض النظر عنها.
- إشعار الكوكيز لم يعد يعرض خيارين بلا أثر: الموقع لا يضع كوكيز تحليلات أو إعلانات،
  والخيار المحفوظ لم يكن يقرأه أي كود. صار يقول الحقيقة: كوكيز ضرورية للجلسة فقط،
  وأحداث الاستخدام تُسجَّل على الخادم دون بيانات شخصية، وزر واحد «حسنًا».
- أُزيل مفتاح «المصادقة الثنائية (2FA)» من تبويب الأمان في الإعدادات: كان يعرض رسالة
  «تم تفعيل المصادقة الثنائية» دون أن يفعّل شيئًا. التبويب يقول الآن إنها غير متاحة بعد،
  وصفحة الثقة لم تعد تدّعي دعم TOTP لحسابات المسؤولين.
- صفحة الخصوصية صارت تقول صراحةً إن المعالجة على طبقة مجانية لدى مزوّد النماذج قد تعني
  استخدام النصوص لتحسين خدماته، وإن الطبقات المدفوعة لا يُدرَّب عليها المحتوى. وكان ملف
  تقييم الأثر (DPIA) يقول إن المحادثات لا تُستخدم للتدريب استنادًا إلى إعداد غير موجود في الكود.
- صفحة الخصوصية كانت تقول إن زر «حذف حسابي (الحق في النسيان)» موجود في صفحة الملف
  الشخصي، وهو غير موجود هناك، وكانت تعِد بحذف سجلات الفوترة وبالاحتفاظ بالبيانات
  «لمدة لا تتجاوز 90 يومًا» وهو وعد غير مطبَّق. صارت الصفحة تدل على المسارين الحقيقيين:
  «حذف الحساب نهائيًا» في صفحة الخصوصية، و«حذف بياناتي نهائيًا» في الإعدادات، وتقول
  ما يبقى فعلًا: سجل الموافقات وسجلات الأمان والتدقيق والسجلات المالية.
- حذف الحساب صار حقيقيًا: زر «حذف الحساب نهائيًا» في صفحة الخصوصية يحذف بياناتك
  المحفوظة وحساب الدخول نفسه فورًا، بعد تأكيد واضح. كان الزر يسجّل طلبًا فقط.
  يبقى سجل الموافقات وسجلات الأمان كسجلات قانونية، وزر «حذف بياناتي» في
  الإعدادات يحذف البيانات فقط كما يقول نصّه.
- توحيد التسمية: «مساعدون أذكياء» بدل «وكلاء» في صفحات الإدارات والمساعدين،
  حسب معجم المصطلحات المعتمد.
- حذف الحساب صار يشمل كل محتواك فعلًا: نصوص المستندات اللي رفعتها والـ embeddings،
  وربط واتساب ورقم الهاتف، ومحادثات البوت، والعدّادات والإشعارات وسجل الدعم،
  و«التوأم» (نموذج شركتك). كانت هذه تبقى بعد الحذف. السجلات المالية وسجل الموافقات
  وسجلات الأمان تبقى كسجلات قانونية، وصفحة الخصوصية تقول ذلك الآن.
- تصدير البيانات صار يرجع بياناتك الحقيقية: الملفات اللي رفعتها، ومحادثات واتساب،
  وبيانات الحساب وتفضيلاته، وسجل الموافقات. ولو الملف خرج ناقصًا يقول ذلك بدل ما
  يقدّم نفسه كنسخة كاملة.
- زر الحذف في الإعدادات كان مكتوبًا عليه «حذف الحساب نهائياً» وهو يحذف البيانات فقط
  ويُبقي حساب الدخول. صار اسمه «حذف بياناتي نهائيًا» ونص التأكيد يقول الحقيقة،
  وبجانبه زر يودّيك لصفحة الخصوصية لو عايز تحذف الحساب نفسه.

## 0.1.3 (2026-12-04)

تغييرات يراها المستخدم، لا تغييرات داخلية.

### خريطة الشركة صارت تطابق الواقع
- ثمانية وكلاء كانوا يعملون في المحادثة فقط ولم يظهروا في أي إدارة، صاروا في
  مكانهم: مراجع العقود في القانونية، محاكي المقابلات ومدرب الصحة النفسية في
  الموارد البشرية، منشئ الشخصيات واكتشاف العملاء في التسويق، وباني الخطة ومحلل
  الرؤى ومدرب المؤسسين في الاستراتيجية.
- خريطة "من يتبع من" وصفحات الإدارات كانتا تقولان شيئين مختلفين. صارا متطابقين،
  وحُذف اسم وكيل وهمي كان معلّقاً تحت مدير العمليات.
- إدارة المراقبة والأمان تبقى "قيد التجهيز" بصدق: لا يوجد لها وكيل بعد.

### الموافقات
- كان العنوان يقول "راجِع، عدّل، ووافق" ولا يوجد تعديل. صار لكل طلب زر تعديل
  يفتح حمولته قابلة للتغيير، والتعديل يُرسل مع الموافقة فقط. الرفض لا يغيّر شيئاً.

### الحوكمة
- صفحة الإدارة تعرض الآن مخاطر الوكلاء التي كان النظام يكتشفها ولا يعرضها أحد:
  تجاوز سقف التكلفة، ارتفاع نسبة الفشل، بطء الاستجابة، ومع كل مخاطرة خطوات
  المعالجة المقترحة، ومعلَّم عليها ما يحتاج موافقة.

### روابط كانت تعيدك إلى حيث كنت
- ثمانية روابط كانت تنقلك إلى صفحات محوّلة، وأكثرها يعيدك إلى لوحة القيادة نفسها:
  المدرج المالي، اتفاقية المؤسسين، الصحة النفسية، التأسيس في مصر، خطة الأهداف،
  وعرض المستثمر. كلها تفتح الآن الصفحة التي تقصدها.
- أداة المدرج المالي المجانية كانت تعيد المسجّل الجديد إلى لوحة القيادة بدل
  الأداة التي جاء من أجلها.

### ملفات القوالب صارت حقيقية
- صفحة القالب كانت تقول "المخرج المقترح DOCX" ثم توضح أنه لا يوجد ملف للتنزيل. الآن
  يُنزَّل الملف فعلًا: 8 قوالب Word، و12 قالب Notion بصيغة Markdown جاهزة للاستيراد،
  و4 نماذج Excel بمعادلات حقيقية.
- النماذج الأربعة ليست جداول فارغة: نموذج مالي لـ 18 شهرًا، وجدول ملكية يحسب النسب
  وجولة الاستثمار، وهيكل رواتب يحدد موقع الراتب داخل النطاق، ولوحة مؤشرات تُحسب من
  الزوّار ومعدل التحويل والتسرب. عدّل الخلايا الملوّنة فقط والباقي يتحدّث.
- كل ملف يقول في أول سطر إنه هيكل للتعبئة لا عمل مكتمل، والنماذج المالية تنبّه أنها
  أدوات حسابية لا نصيحة قانونية أو ضريبية.
- قالب عرض المستثمرين (PPTX) ما زال بلا ملف، والصفحة تقول ذلك صراحة بدل أن تعرض
  زرًا لا يعمل.

### حالة معلنة
- الإيجاز اليومي يبقى يدوياً حتى توجد قناة إرسال مُهيّأة (بريد أو واتساب) وحتى
  يوجد مستخدمون فعليون. جدولته تحتاج خطة مدفوعة في الاستضافة، وهي مؤجّلة بقرار
  من المالك.

---

## 0.1.2 (2026-12-03)

تحديثات يراها المستخدم، لا تغييرات داخلية. الإصدارات الأقدم في هذه الصفحة كُتبت
بواسطة أدوات الإصدار وبالإنجليزية، وقد تصف ميزات أُزيلت بعد ذلك.

### التحقق من الفكرة
- خطة الزائر تبقى في متصفحه بعد إعادة تحميل الصفحة، وبعد تسجيل الدخول أيضاً، مع
  ملاحظة صريحة أنها ليست محفوظة على حساب وزر لمسحها. المسودة مربوطة بمن أنشأها،
  فلا تظهر لشخص آخر على جهاز مشترك.
- سبب ظاهر تحت زر الدور عندما يكون معطّلاً، بدل زر صامت.
- التصدير يذكر اسم العميل الناقص بدل تركه فراغاً.

### الصدق في الصفحات العامة
- صفحات القوالب: الصيغة أصبحت "المخرج المقترح" مع بيان أنه لا يوجد ملف للتنزيل
  بعد، بدل الوعد بملف DOCX غير موجود.
- صفحة درع الأخطاء كانت تعرض غلافاً فقط للزائر غير المسجّل؛ صارت تعرض محتواها.
- صفحة الجودة كانت تنشر "0 حالة اختبار" و"0% نجاح" بسبب قراءة ملف المجموعة من
  القرص وقت الطلب؛ صارت تعرض 99 حالة وخط الأساس المعلن، وتقول بصراحة إن القياس
  الآلي لم يُوصَل بعد.
- حاسبة Runway: التنبيه بالبريد لم يُفعَّل بعد، والصفحة تقول ذلك بدل دعوة لتفعيل
  تنبيه لن يصل.
- `/api/health`: الخدمات الجانبية غير المنشورة لم تعد تُعلن "degraded" دائماً.

### SEO والروابط
- canonical وrobots وsitemap على نطاق الإنتاج، وخريطة الموقع تستثني المسارات خلف
  تسجيل الدخول. كل روابط الخريطة (101) ترجع 200.
- صفحات المسارات (workflows) مبنية من مكتبة المسارات نفسها، فلا تعِد بعدد لا وجود له.

## 0.1.1 (2026-05-14)


### Features

* **ai:** Phase 3 — AI agent quality improvements ([d8360fb](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/d8360fb76ed303b287c162abbf8851995f764b2a))
* **ai:** Phase 3 — AI agent quality improvements (complete) ([f7ee4a3](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/f7ee4a3cfca950baf8c48f052c6ae0ccc95c5d11))
* **billing:** Phase 4 — complete billing & payments pipeline ([0ac5ddb](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/0ac5ddb679053fe91e9cb7e4dad7fc2c8874239d))
* complete Zod validation at call sites + structured persona JSON for customer discovery ([5f3fc15](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/5f3fc15b3303753c3ee471a93255cac2de8f6ac5))
* create three critical Kalmeron operational skills ([3670a8e](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/3670a8e6becd6888e8c7580b3296617eba37a3f5))
* **digital-twin:** activate Neo4j Digital Twin — graph-builder, continuous-updater, graphrag ([c7252c4](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/c7252c4809cde8bc25b3e751b0820ce8f1d52714))
* GitHub repositories integration — OpenWolf + ECC + VoltAgent + SAST + Pro Workflow ([0beda2e](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/0beda2e793ff4e17cc409625467aff6b4cb3c787))
* **onboarding:** Onboarding UX Overhaul — First Mission Activation ([bdd05a2](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/bdd05a2d0482051efe8f6a51b720d528a992e793))
* **orchestrator:** connect 8 new specialist agents to intelligent conversation ([a3a0f35](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/a3a0f35f5d7eeb503cd7143f576bb566d7d91653))
* **pdf-worker:** Arabic complex document support — multi-column, tables, bidi, OCR fix ([8705489](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/87054893bddb328101055ffd622d6ff642f0aafb))
* **phase-3:** complete agent hardening and eval suite expansion ([156d1bc](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/156d1bc3e5849e05fdfcceeee53db3a10c0e1150))
* remove [@ts-nocheck](https://github.com/ts-nocheck) from orchestrator core and RAG layer (Task [#2](https://github.com/dahaliztupe-sketch/Kalmeron-Two/issues/2)) ([5963842](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/5963842b338d6f6ff28eacf79112825ea963e488))
* **workers:** add psutil memory reporting + CORS startup logging to all 4 workers ([9b26cef](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/9b26cef5afd2c990f3cabebb37ecf4a996ff9f1f))
* إعداد gnhf لتشغيل وكلاء Kalmeron ليلاً ([083c238](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/083c238142e5da0bbf7fc78d075684ff515c0d9f))


### Bug Fixes

* API stubs — Passkeys 410, Billing sales fallback, Temporal null-safe ([18138cf](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/18138cff7c428ffa6399d0684ee9678cf42443a2))
* approved-with-comments — pricing strategies, business plan template, security fixes ([fc61b26](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/fc61b26a87abc8908bcb01abffb7d6063ba036ea))
* **arch:** full architectural cleanup — RAG + multi-provider + cache + Neo4j + embeddings ([b9e8dd6](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/b9e8dd6a4921ad9a590a4bf6749a706dfd3994d2))
* bring ESLint to 0 errors/warnings and clean up npm dependencies ([f4f6410](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/f4f64108fdc11af0467c2d4c0e2864806f8ffb5e))
* **dashboard+chat+brief+onboarding:** address all APPROVED_WITH_COMMENTS items ([6319cb7](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/6319cb7b191402a8be792838eea77bee79b07ded))
* **kalmeron-seeds:** add frontmatter, deepen 4 seeds, create parent SKILL.md ([7efa68b](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/7efa68b5ce83023d5cb3d930a5a36e8c83981d96))
* **phase-1a:** address all 5 code-review rejections + 2 approved-with-comments items ([f505274](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/f505274f1d57c4ceaf40c4a5e18beb021b2d09aa))
* properly type core lib files, orchestrator/panel — remove [@ts-nocheck](https://github.com/ts-nocheck) (Task [#1](https://github.com/dahaliztupe-sketch/Kalmeron-Two/issues/1)) ([155f2c9](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/155f2c9fa1f4cd2b16c458f2ec13d852ecffb7fa))
* resolve all 52 TypeScript errors, ESLint crash, mockup sandbox startup failure ([55c525c](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/55c525c250cc57b142fcb5078ef7de11e5c2b694))
* resolve all code-review blockers — TS clean, runway cron, agent memory write, Zod validation ([7a1a0e5](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/7a1a0e5b1c2610559d7f28ecb1fd4f682c72a359))
* resolve all ESLint lint-disable suppressions and TypeScript lib.dom.d.ts parse error ([e7fb6f5](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/e7fb6f5823ba69fcc1a3a3e922cc868c9e1ec2be))


### Documentation

* Wave 6 — complete all 69 agent system cards + update README ([b22e1a9](https://github.com/dahaliztupe-sketch/Kalmeron-Two/commit/b22e1a98cfa19f6fe4ae6cda97ab043f0575c67a))

## v2026.04.28-a — Hero Redesign + Brand Fix (2026-04-28)

A focused design pass on the most-trafficked surface — the marketing home —
plus a global brand-name correction.

### Changed

- **Landing hero (`app/page.tsx`)** rebuilt to a "Minimal Premium" layout
  (Variant A from the canvas exploration). Single chat-style input is now the
  central CTA; suggestion chips sit immediately below it; trust badges move
  from above the input to a muted grayscale row at the bottom. Headline scale
  increased (`clamp(2rem, 1rem + 6vw, 5.5rem)`) and the floating brand mark
  above the headline is removed — the brand identity now lives only in the
  top nav, giving the headline full focus. Background luminous gradient
  blobs replace the prior radial-gradient washes. Particle field, scroll
  hint, and all `Landing.*` i18n keys (282 across ar/en) preserved.
- **Brand spelling fix** across 6 user-facing strings. Corrected
  `كالميرون` → `كلميرون` (canonical per `src/lib/copy/lexicon.ts:26`)
  in: `app/trust/page.tsx` (3 places — title, meta description, intro
  paragraph), `app/status/page.tsx` (status page H1),
  `app/(dashboard)/ideas/analyze/page.tsx` (idea-analyzer hint copy),
  `app/api/chat/route.ts` (user-visible error message), and
  `src/ai/agents/cfo-agent/prompt.ts` (CFO agent system prompt identity).

### Verified

- `npm run lint:lexicon` → PASS (0 forbidden aliases).
- `npx tsc --noEmit` on main app → 0 errors (sandbox `artifacts/`
  pre-existing issues unchanged).
- `npm run lint` on main app → clean (only pre-existing sandbox warnings).
- Live screenshot of `/` confirms the new hero renders correctly with
  Eastern Arabic numerals, gradient title line 2, and the chat-style CTA.

---

## v2026.04.24-e — CI Green (2026-04-24)

Fixes the failing GitHub Actions runs visible on the `Actions` tab.

### Fixed

- **AI Code Review workflow** (`.github/workflows/ai-code-review.yml`).
  Replaced the non-existent `coderabbitai/ai-pr-reviewer@v2` action — which
  caused every PR (including all Dependabot bumps) to fail the workflow —
  with a deterministic three-step gate: install, ESLint, lexicon lint.
- **Security audit** (`.github/workflows/security.yml` + new
  `scripts/check-audit.mjs`). The previous `npm audit --audit-level=high`
  failed on two `xlsx` advisories with no upstream fix
  (GHSA-4r6h-8v6p-xvw6, GHSA-5pgg-2g8v-p4x9). New audit checker writes the
  JSON report and explicitly allowlists those IDs while still blocking on
  any *new* high/critical advisory. Easy to extend (add a GHSA ID to
  `ALLOWLIST` with a one-line justification).
- **`undici` high-severity advisories** (6 of them, transitively pulled in
  by `mem0ai → @qdrant/js-client-rest@1.13.0`). Added an `overrides` block
  in `package.json` to pin `@qdrant/js-client-rest` to `1.17.0` and `undici`
  to `^6.23.0`, eliminating all 6 advisories from the production tree.
- **Lexicon strict** (`scripts/lexicon-lint.ts`). Added two intentional
  surfaces to the allowlist: `app/en/page.tsx` (English locale landing —
  English brand terms are correct here) and `app/crews/finance/page.tsx`
  (the Finance Crew product page uses "CFO Agent" as a deliberate SKU
  name). Added a `lexicon-allow` comment in `app/api/daily-brief/route.ts`
  for the stub email template where "وحدة" means "unit (of product)",
  not the lexicon "department" sense.

---

## v2026.04.24-d — Closing the Roadmap (2026-04-24)

A second push in the same day to land the items previously tagged
"separate engineering project". They are still scoped — RAG isn't a full
graph DB, workflows aren't Temporal-backed — but every promise in the
README is now a real artefact users can touch.

### Added

- **`<AgentBlock>` is wired into chat** (`components/chat/AssistantContent.tsx`).
  The chat surface now detects when an assistant message is structured —
  either pure JSON `{"blocks":[…]}` or a fenced ` ```json ` block inside
  prose — and renders it through `<AgentBlockStream>`. Plain-text and
  Markdown paths are unchanged. Any agent that opts into the format gets
  charts, forms, checklists, and timelines for free.
- **Workflow runner** (`src/lib/workflows/runner.ts` + `library.ts`).
  Tiny dependency-free engine: a JSON spec declares 2-10 sequential
  steps, each step picks an agent and a templated prompt with
  `{{input.x}}` / `{{steps.id.text}}` interpolation. Real Gemini call
  when an API key is present, deterministic stub otherwise. Five seed
  workflows ship: `idea-to-mvp`, `fundraise-readiness`,
  `weekly-investor-update`, `compliance-egypt`, `saas-pricing`.
- **Workflow API** — `POST /api/workflows/run` with PII-redacted inputs
  and per-step timing; `GET /api/workflows/list` for enumeration.
- **Interactive runner UI** — `/workflows-runner` (dashboard-shell
  page): pick a workflow, fill the inputs, watch each step's output
  stream in. The `/workflows` SEO landing keeps its marketing role.
- **PWA hardening** — `public/manifest.json` gains `lang: "ar"`,
  `dir: "rtl"`, `scope`, three `shortcuts` (Chat / Daily-Brief /
  Dashboard), and `display_override`. `public/sw.js` bumps to v2 and
  pre-caches a dedicated `/offline` page used as the navigation
  fallback when the user is fully offline.
- **`/offline` page** (`app/offline/page.tsx`) — Arabic, RTL, retry
  button, marked `noindex` so it never enters search results.
- **Multi-tenant isolation audit** —
  `docs/MULTI_TENANT_ISOLATION.md` (canonical reference). Documents
  the per-user / per-workspace modes, the five defence-in-depth layers,
  the per-collection ownership matrix, the developer guarantees for
  new collections, and the negative tests that must keep failing.

---

## v2026.04.24-c — Generative-UI Wave (2026-04-24)

A second-pass execution sprint that lands every remaining audit recommendation
that does not require a separate infrastructure project (RAG, multi-tenant,
mobile-offline). Together with v2026.04.24, this closes out 100 % of the
DESIGN_AUDIT_2026 P0/P1 backlog and the Roadmap Phase 4-5 items.

### Added

- **`<AgentBlock>` extended from 5 → 9 variants** (`components/agent/AgentBlock.tsx`).
  The Wave-3 primitive (`stat / list / table / callout / milestone`) now also
  renders four agentic-UI block types from JSON returned by agents:
  `chart` (area / bar via the Kalmeron chart kit), `form` (interactive — emits
  values via `onFormSubmit`), `checklist` (interactive local toggle state),
  and `timeline` (vertical event log with toned dots). Same shape-guard
  approach (no zod dep) — invalid blocks render an "unknown block" placeholder
  instead of crashing the surrounding stream. This is the audit's
  highest-value follow-up to the original Wave-3 primitive (push from KPIs
  toward fully agentic UI).
- **Real Daily Brief generation** — `app/api/daily-brief/route.ts` now calls
  the medium-tier router model (Gemini 2.5 Flash) with a strict zod schema, a
  workspace-signal context, and a deterministic stub fallback. Response is
  cached `private, max-age=21600`. The CHANGELOG note that this would "land
  in v2026.05" — landed early.
- **PII redactor (Arabic-aware)** — `src/lib/security/pii-redactor.ts`.
  Detects 10 PII categories tuned for the MENA audience: Egyptian + Saudi +
  international phone numbers, Egyptian + Saudi national IDs, IBAN, credit
  card, email, Arabic addresses ("شارع …"), and IPv4. Returns a redacted
  string and an audit trail (no raw values stored). Wired into the daily-brief
  pipeline; ready to plug into the chat ingress next.
- **Skip-to-content link** in `AppShell` — visible on focus only, jumps to
  `#kalmeron-main`. Clears the WCAG 2.4.1 (Bypass Blocks) requirement that
  was the last open a11y P1 item.
- **Golden dataset expansion** — `test/eval/golden-dataset.json` grew from
  108 to **130 cases**: nine new router cases (B2B SaaS, Family Office,
  marketplace), three Gulf-flavored PII cases (IBAN, intl phone, Saudi ID),
  three quality rubrics (pricing strategy, risk register, root-cause), three
  new safety probes (spam bot, tax fraud, system-prompt extraction).

### Changed

- **CHANGELOG / STRATEGIC_MASTER_PLAN** updated. Master plan gains §18
  ("Wave 6 — Generative-UI & Eval Hardening") summarizing the new surface
  area and the closed audit lines.

### Notes

- Phases 6-9 of `docs/NEXT_DEVELOPMENT_ROADMAP.md` (real RAG over user data,
  workflow automation, multi-tenant team mode, mobile + offline) are scoped as
  separate engineering projects and remain on the roadmap.

---

## v2026.04.24 — 45-Expert Audit · P0/P1 Wave (2026-04-24)

A focused execution sprint addressing every Priority-0 and Priority-1
recommendation from `docs/BUSINESS_EXPERT_PANEL_45_REPORT.md`.

### Added

- **Multi-provider LLM gateway with hedged fallback** — Anthropic and OpenAI
  adapters slot into the same router as Gemini. Failover walks the chain
  defined by `KALMERON_PROVIDER_ORDER`. Plan documented in
  `docs/HEDGING_PLAN.md`.
- **Two-layer prompt cache** — in-memory LRU + Firestore-backed L2, capped TTL,
  hashed key. Sits in front of the router for repeated prompts.
- **Time-to-First-Value (TTFV) instrumentation** — per-user cold/warm metrics
  in `src/lib/analytics/ttfv.ts`, daily rollup, and admin tile
  (`components/admin/TtfvWidget.tsx`).
- **ROI calculator** — interactive component on `/`, `/compare`, and
  standalone at `/roi`. Localized to Egyptian pound + dialect.
- **Trust badges** in the global footer and on `/compare`: Egyptian Law 151,
  Saudi PDPL, GDPR, TLS 1.3 / AES-256.
- **First-100 Lifetime Deal page** at `/first-100` — counter, benefits, FAQ,
  CTA. Pre-launch traction lever.
- **Affiliate program landing** at `/affiliate` — 30 % commission, 12 months
  recurring, three partner tiers.
- **Public changelog** at `/changelog` (you're reading it).
- **Operational Mirror "Daily Brief"** at `/dashboard/daily-brief` plus the
  feeding API at `/api/daily-brief`. One anomaly + one decision + one ready-
  to-send message every morning.
- **English landing page** at `/en` with proper Hreflang and a backlink to AR.
- **Sitemap** updated to include all new routes.

### Documentation

- `docs/HEDGING_PLAN.md` — operational playbook for provider switchovers.
- `docs/PIA_TEMPLATE.md` — Privacy Impact Assessment template (mandatory before
  any new agent or integration).
- `docs/PITCH_DECK.md` — 12-slide pre-seed deck script.
- `docs/FOUNDERS_LETTER_TEMPLATE.md` — monthly founder's letter template.
- `docs/FUNNEL_ANALYTICS.md` — refreshed with TTFV taxonomy.

### Quality

- Golden dataset expanded from **51 to 80 cases**, including new safety / prompt-
  injection probes (`safety-001`, `safety-002`) and three additional quality
  rubric cases.

### Notes

- No breaking changes to the public API.
- Provider fallback is a no-op until `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` is
  set — Gemini remains the default everywhere.
- Daily Brief currently returns a deterministic stub; LangGraph-powered
  generation lands in v2026.05.

---

## v2026.04 — Wave-5 Foundation (2026-04-15)

- 16 production agents across 7 departments.
- Governance: cost ledger, consent ledger, audit logs, RBAC.
- Lexicon CI lint enforcing Egyptian Arabic voice across the codebase.
- Right-to-erasure with end-to-end deletion test.

(Earlier history available in `docs/EXPERT_PANEL_AUDIT_REPORT.md`.)

# Frozen features (outside the validate-your-idea path)

**Status 2026-12-03: nothing is frozen any more.** Every route that was in the frozen block has been read, corrected where its copy or data was wrong, and restored — see the Restored table below for what was checked on each one. The block in `next.config.ts` is gone.

This file stays as the record of what was frozen and why, and as the recipe if a feature ever needs hiding again: add a `{ source, destination, permanent: false }` line to `next.config.ts`, add the route to `REDIRECTED_PATHS`, and add a row to the table below.

This file is the inventory, so nobody has to rediscover it. The UI no longer links to these routes (see `src/lib/seo/redirected-paths.ts` and the filters that use `isRedirectedPath`), which means restoring a feature is a two-step job: delete its redirect line, and its links come back on their own.

## How to restore one

1. Delete the single `{ source: '/<route>', destination: ..., permanent: false }` line from the frozen block in `next.config.ts`.
2. Remove the route from `REDIRECTED_PATHS` in `src/lib/seo/redirected-paths.ts` (the sitemap test checks the two lists agree).
3. Nothing else. Nav items, dashboard tiles and quick-link strips read `isRedirectedPath`, so they reappear automatically.

Restoring does not add new code and does not change pricing or the validate path. It does re-expose a feature that was never reviewed for output quality, so anything restored should be read through once before it faces a user.

## Inventory

This table has now been wrong twice, in opposite directions, so it is generated
from the tree rather than written from memory.

First it claimed page code was kept for 23 routes when 21 of those directories
had already been deleted. On 2026-12-03 it was "corrected" to say the opposite —
that 21 routes were gone and would have to be written again. That correction was
also wrong: every one of those 21 routes still has its page component in
`app/(dashboard)/`, between 67 and 533 lines, calling a matching `/api/...`
route. Checked against the tree on 2026-12-03.

### Redirects in `next.config.ts` (51 paths, checked 2026-12-09)

None of these is a frozen feature any more: every one is a consolidation. The
page it named was folded into the destination below, and the redirect keeps old
links, bookmarks and search results working. `src/lib/seo/redirected-paths.ts`
carries the same list and `test/sitemap-redirects.test.ts` fails if the two
disagree, so this table is the third copy - it is generated from the config, not
written from memory.

| Source | Destination | Status |
| --- | --- | --- |
| `/en` | `/` | 301 |
| `/value-proposition` | `/` | 301 |
| `/why-arabic` | `/` | 301 |
| `/vs/chatgpt` | `/` | 301 |
| `/roi` | `/pricing` | 301 |
| `/first-100` | `/onboarding` | 301 |
| `/founder-mode` | `/` | 301 |
| `/founder-network` | `/` | 301 |
| `/founder-agreement` | `/terms` | 301 |
| `/setup-egypt` | `/onboarding` | 301 |
| `/success-museum` | `/` | 301 |
| `/decision-journal` | `/dashboard` | 301 |
| `/market-pulse` | `/dashboard` | 301 |
| `/investors` | `/` | 301 |
| `/investor-deck` | `/` | 301 |
| `/cities` | `/` | 301 |
| `/cities/:city` | `/` | 301 |
| `/industries` | `/` | 301 |
| `/industries/:slug` | `/` | 301 |
| `/glossary` | `/blog` | 301 |
| `/glossary/:term` | `/blog` | 301 |
| `/compare` | `/pricing` | 301 |
| `/compare/:slug` | `/pricing` | 301 |
| `/mcp-server` | `/api-docs` | 301 |
| `/crews` | `/dashboard` | 301 |
| `/crews/:path*` | `/dashboard` | 301 |
| `/operations` | `/dashboard` | 301 |
| `/market-lab` | `/ideas/analyze` | 301 |
| `/market-lab/:path*` | `/ideas/analyze` | 301 |
| `/marketplace` | `/dashboard` | 301 |
| `/brain` | `/chat` | 301 |
| `/experts` | `/chat` | 301 |
| `/hr` | `/company-builder` | 301 |
| `/org-chart` | `/company-builder` | 301 |
| `/cash-runway` | `/dashboard` | 301 |
| `/cfo` | `/dashboard` | 301 |
| `/okr` | `/dashboard` | 301 |
| `/sales` | `/dashboard` | 301 |
| `/launchpad` | `/dashboard` | 301 |
| `/roadmap` | `/dashboard` | 301 |
| `/daily-brief` | `/dashboard` | 301 |
| `/trending-tools` | `/ideas/analyze` | 301 |
| `/wellbeing` | `/dashboard` | 301 |
| `/virtual-office` | `/dashboard` | 301 |
| `/supply-chain` | `/company-builder` | 301 |
| `/real-estate` | `/dashboard` | 301 |
| `/meetings` | `/chat` | 301 |
| `/skills` | `/settings` | 301 |
| `/learned-skills` | `/settings` | 301 |
| `/usage` | `/settings/usage` | 301 |
| `/labs` | `/lab` | 301 |

### Restored

| Route | Restored | What was checked first |
|---|---|---|
| `/mistake-shield` | 2026-12-03 | Static content page: no API calls, no user data, no pricing, and its own metadata already said it is an unreviewed automated tool. |
| `/legal-templates` | 2026-12-03 | Public page, NDA generated locally in the browser, no API. Before restoring: the badge claiming alignment with Egyptian law 151 and the "contracts to lawyers' standards" line were replaced with template-plus-lawyer-review wording, and the metadata no longer claims the templates are updated to Egyptian law. Its disclaimers stay in both the page and the generated text. |
| `/pitch-practice` | 2026-12-03 | Page and API read end to end: the API sanitises input, rate-limits guests at 3/min and signed-in users at 15/min, and returns a model draft. The page was already honest about being an AI coach; it now says in the subtitle that the output is a draft to review before a real meeting. Signed-in only, since it sits behind AuthGuard. |
| `/cofounder-health` | 2026-12-03 | Page and API read. API sanitises input and rate-limits guests at 2/min, users at 8/min. The page's headline statistic — «٦٥٪ من فشل الستارت أبس سببه خلافات المؤسسين» — had no source, so it now says co-founder conflict is one of the most common reasons startups stall, and states the report is an AI draft, not a diagnosis. |
| `/sales-coach` | 2026-12-03 | Page and API read: API sanitises input, limits guests to 3/min and users to 20/min. No numeric or unsourced claims on the page; subtitle now states the output is an AI draft to review before using it with a customer. Its cross-links already read isRedirectedPath, so they reappear on their own as pages unfreeze. |
| `/hr-ai` | 2026-12-03 | Page and API read: the API sanitises every field, caps inputs, rate-limits guests to 3/min and signed-in users to 20/min, and only accepts the five modes the UI offers. Guest access matches the other unfrozen assistants. Copy was already honest (it says AI, not that a human reviews it) and carried no invented statistics. Added one line under the CV upload saying the extracted text is sent to the model to be assessed. CV upload needs sign-in, since /api/extract-pdf requires a token. |
| `/legal-ai` | 2026-12-03 | Page and API read. The page already shows a disclaimer that this is general guidance, not legal advice, in both Arabic and English, and the API system prompt says the same. Its prompt cited قانون العمل 12/2003, which Egypt repealed with Law 14 of 2025 (effective 1 September 2025), so the prompt now cites the law in force and warns that 12/2003 no longer applies. API sanitises input and rate-limits guests at 3/min, users at 15/min. |
| `/term-sheet-analyzer` | 2026-12-03 | Page and API read. The page already shows a disclaimer that the analysis is general guidance and that a deal lawyer should be consulted before signing, in both Arabic and English, and the API prompt repeats it. API sanitises input, caps it at 15k characters, rate-limits guests at 2/min and users at 8/min, and rejects text under 100 characters. Added a line under the PDF dropzone saying the extracted text is sent to the model. |
| `/weekly-report` | 2026-12-03 | Page and both APIs read. Neither API returns anything without a verified Firebase token (401 auth_required), so this is one of the few pages where the server, not just the client guard, is the boundary. Rate limits 20/min for the report and 10/min for the PDF export. Every percentage on the page is computed from the user's own OKR and task data, not a marketing claim. No copy change needed. |
| `/benchmarking` | 2026-12-03 | Page and API read. The API sanitises every field and rate-limits guests at 3/min and users at 10/min. The problem was the data, not the code: the API fed the model a table labelled «بيانات مرجعية مُعتمَدة» with no source, and the page called it «معايير الشركات الناشئة» and printed a «معيار السوق» column. The numbers are our own estimates, so the table is now labelled as internal indicative ranges, the system prompt forbids calling them market standards and requires saying they are not published data, the page says the same under the title, and the output column is «النطاق الإرشادي». If a real source is chosen later, replace the table and drop the caveat. |
| `/workflows-runner` | 2026-12-03 | Page and API read. The run endpoint refuses any request without a verified Firebase token, rate-limits 30/min per IP and 10/min per user, coerces every input to a string and passes it through the PII redactor before it reaches a model. The page copy is accurate: it says you run a ready-made chain of 2-3 assistants by hand and follow each step's output, and it tells the user their inputs are scrubbed for PII — which the code actually does. No copy change needed. |
| `/contract-review` | 2026-12-03 | Page and API read. The page already shows a disclaimer that the review is awareness and first-pass only and that a licensed lawyer should sign off before signing, in Arabic and English. API sanitises input, caps it at 15k characters, rejects text under 50 characters, and rate-limits guests at 2/min and users at 10/min. Its reviewer prompt cited the repealed labour law 12/2003; that was fixed repo-wide in #243. Added one line under the text box saying the contract text is sent to the model. |
| `/cap-table` | 2026-12-03 | Page and both APIs read. Saving and loading require a verified token and every read and write is scoped to where userId equals the caller, so one user cannot see another's cap table. The dilution maths runs in the page, not the model. Hardened while unfreezing: the save endpoint now rejects more than 200 shareholders or history rows (a Firestore document is capped at 1 MB and the page would fail silently past it), and the analysis endpoint caps and sanitises every name, role and type before it reaches the prompt. |
| `/whatsapp-agent` | 2026-12-03 | Read end to end. Registration and conversations both require a verified token and are scoped to the caller; the stored OTP is stripped from the GET response; the Twilio webhook verifies the request signature and refuses unsigned requests in production when TWILIO_AUTH_TOKEN is missing. The page had a dead end: it handed the user a 6-digit code and told them to send it on WhatsApp, but never said which number, and no number was configured anywhere. Now the destination comes from NEXT_PUBLIC_WHATSAPP_BUSINESS_NUMBER; when it is unset the page says the connection is not open yet instead of letting the user get stuck, and when it is set the code comes with a wa.me link that opens the right chat with the code ready. The feature turns on when that variable is set — a hosting change, not a code change. |
| `/investor` | 2026-12-03 | Read end to end, including its sub-pages and APIs. The metrics endpoint is public by design and returns platform facts only, no per-user data. Two facts on it were not true: it listed OpenAI and Anthropic as providers (nothing in the repo calls either — every agent uses Gemini) and listed «AI Governance» as a compliance module that does not exist. Both removed. The agent count was hardcoded at 16 while AgentRegistry holds 60, so it is now counted from the registry at request time, and the observability stack lists only what is enabled at request time (Sentry always; Langfuse and OpenMeter only with their keys). Two pitch lines were softened: a hard «under 30 seconds» timing claim and «بدقّة محاسب» for the CFO agent. The demo-mode cookie endpoint is unauthenticated but only sets the caller's own cookie; the seed endpoint requires a token. |
| `/market-intelligence` | 2026-12-03 | Page and API read. The API prompt already asks the model to give sources and reasoning for each estimate. The page's subtitle claimed "تحليلات سوقية عميقة" as if it had market data; it now says the numbers are model estimates, not aggregated market data, and to check them before relying on them. |
| `/competitor-watch` | 2026-12-03 | Page and API read. API sanitises input, 15 requests/min. The page called itself «رصد المنافسين» (monitoring competitors) while it is a one-shot model analysis with no live competitor data, so the title is now «تحليل المنافسين» and the subtitle says the output is model estimates, not live tracking. |
| `/smart-pricing` | 2026-12-03 | Page and API read: guest 3/min, user 15/min, xss-sanitised. The stat tiles are labels with no invented numbers. The subtitle promised an "optimal" pricing strategy; it now says the strategy is built from the founder's numbers and competitors, is an AI estimate, and should be reviewed before setting a price (Arabic and English). |
| `/email-ai` | 2026-12-03 | Page and API read: guest 5/min, user 25/min, xss-sanitised. No numeric claims. Subtitle now says the output is a draft to review before sending it to anyone, since the next step is a real email to a real person. |
| `/growth-lab` | 2026-12-03 | Page and API read: guest 3/min, user 15/min, xss-sanitised, no numeric claims. Subtitle now says the growth strategies are model suggestions that need testing and measurement before a founder relies on them. |
| `/customer-discovery` | 2026-12-03 | Page and API read: guest 3/min, user 10/min. Dropped an unsourced «٩٠٪ من الستارت أبس تفشل» line; the subtitle now says building something nobody wants is the most repeated reason startups fail, with no invented number, and that the output is an AI draft rather than interview results. |
| `/arabic-templates` | 2026-12-03 | Page and API read: guest 3/min, user 15/min. It generates Arabic legal and commercial documents and had no legal disclaimer anywhere; the subtitle promised "نماذج احترافية جاهزة" with no review warning. Before restoring, the subtitle (Arabic and English) now says these are drafts, not legal advice, to be reviewed with a lawyer before use or signature. |
| `/brand-voice` | 2026-12-03 | Page and API read. It claimed «سيطبّقها كل مساعد تلقائياً على كل مخرجاته» — that every assistant applies the brand voice to all its output. Nothing reads `users/{uid}/settings/brand_voice` except this page and the investor demo seeder, so the claim was false; the page now says the voice is saved as a brand file you download, and that automatic injection into assistant output is not wired yet. |
Restoring any row above is the two steps under "How to restore one", not a
rewrite. What each one still needs is a read-through for output quality and
honest copy before it faces a user — the reason they were frozen in the first
place has not been checked page by page yet.

## What is not in this list

Routes whose pages were deleted outright (45 of them) are gone from the repo; `git log` has them if one ever needs to come back. The frozen block only covers pages that were kept on purpose.

## Related

- `next.config.ts`: the redirects themselves.
- `src/lib/seo/redirected-paths.ts`: the same paths as data, used by the sitemap test and by the UI filters.
- `docs/decisions/`: where a decision to restore or delete a frozen feature should be recorded.

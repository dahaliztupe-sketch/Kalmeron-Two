# What needs a human

Things the code cannot settle: accounts, settings, money, legal exposure, or a judgement call about what the product is. Each item says what is blocked, what I checked, and what the smallest decision looks like.

Last reviewed: 2026-12-03 (evening, against the live site and the tree).

## 1. Deploys are manual (resolved as a process, not as an integration)

The live site is now current: main was deployed on 2026-12-03 with a Vercel deploy hook, and the honest copy, the smaller nav, the unfrozen routes and the guest plan are all live.

Residual: the Vercel project's GitHub integration stopped triggering builds after 2026-11-28, so a push to main does not deploy by itself. Every release currently needs the hook. Reconnecting the Git integration in Vercel is a dashboard setting on the owner's account.

## 2. Billing code (code side resolved)

`/api/billing/checkout` and `/api/billing/fawry/checkout` both return 503 with an Arabic "not enabled yet" message when their keys are absent, which is the case today. `/pricing` says the product is experimental and no payment is taken, and that is true.

Residual: `src/lib/billing/plans.ts` still carries placeholder prices, and three unused components sit in `components/billing/`. Before any merchant key is added, the prices and the `/pricing` copy must be real first, in that order.

## 3. Age requirement — resolved for the account holder, one residual rule

Google's Gemini API terms say: "You must be 18 years of age or older to use the APIs." The account holder meets that requirement, so the account itself is fine.

The same paragraph adds a second rule: the service must not be "directed towards or is likely to be accessed by individuals under the age of 18". Kalmeron is a founder tool, not a product aimed at minors, but marketing copy and any school or student outreach should stay clear of that line. Reviewed 2026-12-03 against https://ai.google.dev/gemini-api/terms.

## 4. Code scanning configuration

GitHub reports a failing check named "CodeQL: 1 configuration not found" on pull requests. The CodeQL analysis workflow itself passes. Fixing it needs repository settings access (Settings → Code security); the automation token has Contents and Pull request write only, no security scope.

## 5. Signup funnel stage (resolved in code)

`/api/auth/mark-signup` existed but nothing called it, so the first funnel stage was always zero. `contexts/AuthContext.tsx` now calls it once when Google returns a brand-new account (popup and redirect flows). Residual: nobody has watched the number move in production yet, because that needs a real sign-up.

## 6. Output quality review

Nothing in the repo has been read end to end by a person for quality. The audit asked for a review of ten real outputs; that is a human judgement, not a test. Until it happens, every claim about output quality stays out of the marketing copy.

## 7. Name, logo, domain

The product name lives in `src/lib/brand.ts` and the locale files. `scripts/rename-brand.mjs` exists for a rename. A new name, logo file and domain are all owner decisions. No domain is being bought for now (owner's instruction, 2026-12-03), so the site stays on the `vercel.app` address and the rename gets more expensive the longer copy accumulates.

## 8. Frozen features (resolved)

`docs/FROZEN_FEATURES.md` now matches the tree: 0 routes still frozen, 2 restored (`/mistake-shield`, `/legal-templates`), 21 whose code had already been deleted. Residual product question: whether those two restored routes deserve a place in the nav, or should stay reachable but unlinked.

## 9. Payment and tax questions

Egypt Calc covers income tax, VAT and social insurance rates, and the legal corpus covers Egyptian law. Whether the numbers and citations are current is a question for an accountant or lawyer. The app says so in its own disclaimers, and that is as far as code can go.

## 10. A personal Gmail address is published on four pages

`src/lib/site.ts` sets `CONTACT_EMAIL = "abdalrahman32008@gmail.com"`, and `/pricing`, `/contact`, `/privacy` (twice) and `/terms` render it. It is the only personal contact detail in the repo; the phone numbers in tests are placeholders.

That is a live, public, personal address, so it is the owner's call, not mine. Options: keep it (a founder tool with one visible address reads as a small honest product), or swap it for a role address (`hello@`, `support@`) on a domain he owns. Nothing has been changed.

## 11. `CRON_SECRET` for the scheduled jobs

`vercel.json` schedules seven jobs: health probe, Firestore backup, cost aggregation, credit reset, runway alerts, weekly review and restore drill. Every one of them refuses to run until `CRON_SECRET` is set in the Vercel project, so all seven return 503 today. Setting an environment variable is a dashboard action on the owner's account; it costs nothing and leaks nothing.

## 12. Which Google account may be used for the signed-in walkthrough

Sign-in is Google-only, so the signed-in half of the product (dashboard, company roles, saved plans) has never been clicked through by an agent. That needs an account the owner is willing to have used for QA. Until he says which, every signed-in check stays unverified, and that limit belongs in any claim about the product working end to end.

Partly mitigated on 2026-12-03 in #190: a visitor's last plan now survives the sign-in reload, and the draft is keyed to the account that made it so a shared browser cannot show one person's idea to another. What stays unverified is everything after that click: whether the plan saves to the account, whether the share link works, and the dashboard itself. That code path is covered by unit tests only.

## 14. Template pages advertise a file format nothing produces

Every template page is labelled with a format (`DOCX`, `XLSX`, `PPTX`) and the legal library page used to say the templates are "editable and downloadable". Nothing in the repo makes or serves those files: there are no `.docx` assets under `public/`, no docx library in `package.json`, and no download route. What actually exists is text: the free NDA generator on `/legal-templates` (downloads `.md`) and `/api/arabic-templates` (returns generated Arabic text, and its own page is still frozen).

The one false promise on the page I am responsible for is fixed: `/legal-templates` now says the NDA generator works now and the rest of the cards show their content for guidance. The wider question is a product one: build real file downloads, or relabel the format on 30+ template pages as the intended output rather than a file you get today. It matters more for the legal and financial templates, where a founder may expect a signed-ready document.

## 15. The free guest allowance is shared by every visitor

`src/lib/plan/guest-cap.ts` caps anonymous plan generations at 100 per day and anonymous role runs at 40 per day, for the whole app, not per visitor. The counter lives in Firestore and fails closed, so the spend bound is real. The side effect: once the day's allowance is used, every visitor sees "انتهى الحد المجاني لليوم" until midnight UTC, and the number is not something the owner can tune without a code change (`GUEST_PLAN_DAILY_CAP` can be set as an env var, but that needs his account).

For a demo that is arguably right, since it bounds spend at the price of one busy day closing the door. The alternative is a per-visitor cap plus a global ceiling, which spreads the allowance but lets one visitor use more. This is a product and money decision, so it is his.

## 16. Pages whose copy was written ahead of the code

Fixed so far, each checked against the tree: the frozen-features inventory, the legal templates library (no downloads exist), the workflows page (15 workflows of 2-3 steps, not 50+ with 5-10 agents), the pricing page, and the encryption wording in the footer.

Still unread by a person: the dashboard pages, which are only reachable signed in. `/benchmarking` in particular presents model output as "MENA data" and "how comparable companies perform", and its backend is a model call, not a dataset. It is frozen today (307 to /dashboard), so nobody sees it, but if it is ever unfrozen the copy needs the same treatment as the workflows page.

## 13. `/api/health` (resolved in code)

Resolved on 2026-12-03 in #189. The four Python sidecars used to default to
localhost URLs and report "unreachable" on every request, so the endpoint said
"degraded" permanently and a real outage would have hidden in the noise. They
are now pinged only when an operator sets their URL and report `not_deployed`
otherwise; the four in-app modules that claimed `connected` with nothing behind
them report `not_checked`. Only Firestore, Firebase Admin, the LLM providers, or
a sidecar someone configured and is down can make the status degraded. `/status`
colours the new states neutral instead of red.

Residual, and it is item 11: `/status` reads the summary written by the
`health-probe` cron, so until `CRON_SECRET` is set the public page still says no
measurement has arrived, and nothing watches the site overnight.

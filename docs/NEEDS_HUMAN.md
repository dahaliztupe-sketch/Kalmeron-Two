# What needs a human

Things the code cannot settle: accounts, settings, money, legal exposure, or a judgement call about what the product is. Each item says what is blocked, what I checked, and what the smallest decision looks like.

Last reviewed: 2026-12-07 (night loop, against the tree; production was not deployed to).
Final state: 2026-12-09, development paused on the owner's instruction. Nothing below was deleted:
every item keeps the state it reached, because the reasoning is the useful part. Items still needing
the owner say so in their own text; closed items carry the date and the decision. `docs/FINAL_STATE.md`
is the one-page summary of where the project stands.

## Decisions the agent took on 2026-12-03 (reverse any of them with one word)

The owner said "do everything that depends on me yourself". These are the items
below where a call was needed and the agent made it. Each one names what changed
so it can be undone.

| Item | Decision | Where it landed |
| --- | --- | --- |
| 2. Billing | Payments stay off. The signed-in Billing tab no longer prints a price from placeholder data; it says the prices are not final. Three unused payment components deleted. | #220 |
| 8. Restored routes | `/mistake-shield` and `/legal-templates` stay reachable but unlinked from the nav. The nav was deliberately shrunk, and neither route has been reviewed by a person yet. | this doc |
| 11. Cron | The public status page no longer shows a "degraded" badge before anything has been measured; it says no measurement has arrived. | #222 |
| 14. Template downloads | No `.docx`/`.pptx`/`.xlsx` export is built now. The pages already say the output is a suggested draft and no file downloads. Building branded documents before the name and domain are settled means building them twice. | this doc |
| 15. Guest allowance | The cap stays shared and global (100 plans / 40 role runs per day), not per visitor. A per-visitor cap multiplies the worst-case spend by the number of visitors, and the whole point of the cap is to bound spend. `GUEST_PLAN_DAILY_CAP` still tunes it from an env var. | this doc |
| 16. Copy drift | `/benchmarking` no longer presents model estimates as MENA market data. | #221 |
| 16b. Benchmarking data | The benchmark table is ours, not a published dataset. It is now labelled as internal indicative ranges, the model is forbidden to call them market standards, and the page says so. Replacing them with a real source is a swap of one table. | #246 |
| 16c. Labour law | Sixteen prompts and templates cited قانون العمل 12/2003, which Egypt repealed with Law 14 of 2025. All now cite the law in force. Figures I could not verify in the new law (notice period, severance, leave days, limitation) are marked as needing the current text rather than copied from the old law. | #243 |
| 18. WhatsApp connection | The register flow handed out a verification code with no destination. It now reads `NEXT_PUBLIC_WHATSAPP_BUSINESS_NUMBER`, says plainly that the connection is not open when it is unset, and offers a wa.me link when it is set. No env var was set. | #250 |
| 19. Investor facts | The investor page listed OpenAI and Anthropic as providers (nothing calls them), «AI Governance» as a module (it does not exist), and 16 agents (the registry holds 60). Facts are now counted from the registry and from enabled services at request time. | #251 |
| 20. Server-side protection | Seven dashboard routes were missing from `proxy.ts`, so a signed-out visitor got the page shell before the client guard redirected. Added, plus a test that fails if a new dashboard route is missing from the list. | #240 |
| 21. Cron authorisation | Three cron routes let themselves run with no secret: two skipped the check when `CRON_SECRET` was unset and the restore drill skipped it entirely. All cron routes now fail closed, and a test discovers every cron route in the tree instead of a hand-kept list. | #260 |
| 22. Agent rosters | Department and expert pages named agent ids that exist nowhere in the registry, so the screen printed raw keys with no Arabic name. Rosters now come from the registry, three expert slugs were mapped to the real agents, and tests fail if a roster names an agent that does not exist. | #270 #273 #274 #277 |
| 23. Department coverage | All ten departments now have a detail page (three had none). A department with no agents says "قيد التجهيز" instead of showing a green "نشط" badge over an empty roster. | #269 #272 #277 #278 #279 |
| 24. Navigation | The sidebar was rebuilt around the pages that exist, the destinations are tested in the running app, and redirects that shadowed real pages were removed. | #266 #267 #268 #275 |
| 25. API inventory | The route inventory now discovers dynamic routes and stops reporting callers as orphans; the honest count is 147 routes and about 5 real orphans. | #254 #261 |

Still his, and not doable from here: the name/logo/domain (7), the contact
address (10), the signed-in walkthrough (12), the CI workflow scope (17), the
CodeQL repository setting (4), the Vercel Git integration (1), real prices (2),
and the tax and legal reading (9).

## Decisions the agent took on 2026-12-05 (reverse any of them with one word)

| Item | Decision | Where it landed |
| --- | --- | --- |
| Account deletion coverage | The wipe missed the most sensitive collections: uploaded document text and embeddings (`rag_chunks`), WhatsApp registrations and transcripts, channel identities, usage counters, queued actions, support tickets, analytics events, and the uid-keyed company twin and time-to-first-value record. All are now wiped. | #394 |
| Records kept after deletion | Financial records (`credit_transactions`, `fawry_orders`, `invoices`) stay, alongside the consent ledger and audit logs, because they are accounting records. The privacy page and the deletion response now name them. To wipe them instead, add each to the list in `src/lib/account/user-data-map.ts`. | #394 |
| Data export | Rebuilt from the same collection map the deletion uses. It now walks `users/{uid}` with its subcollections, pages instead of stopping at 500 documents, reports `truncated` and `failed` rather than shipping a silent partial file, and includes the consent history and the deletion record. | #395 #398 |
| Legal guide | Removed the "30-day grace period" claim (deletion is immediate), documented the export as a `GET`, and corrected the consent ledger path. | #396 #399 |
| Dependency overrides | Dropped three overrides that only restated their direct dependency (`eslint`, `postcss`, `zod`); they were blocking dependabot's npm updates. `postcss` moved 8.5.33 to 8.5.34. | #393 |
| osv-scanner action | Pinned at v2.2.4. v2.7.x removed the `--skip-git` flag our scan args pass, and removing it needs a workflow edit (see item 17). | #386 |
| Dependabot config | Grouped github-actions updates so CodeQL's `init` and `analyze` always bump together, and removed a `/KalmeronMobile` entry for a directory that is not in the repository. | #384 #392 |

## 1. Deploys are manual (resolved as a process, not as an integration)

The live site is now current: main was deployed on 2026-12-03 with a Vercel deploy hook, and the honest copy, the smaller nav, the unfrozen routes and the guest plan are all live.

Residual: the Vercel project's GitHub integration stopped triggering builds after 2026-11-28, so a push to main does not deploy by itself. Every release currently needs the hook. Reconnecting the Git integration in Vercel is a dashboard setting on the owner's account.

Update 2026-12-04 03:12: he chose "you do it yourself" rather than checking the dashboard, so a vault request is open for a Vercel access token with read access (a login entry named "Vercel", password field, sandbox use allowed). With it the deployment list and build logs can be read from here. Read access is enough; project settings stay his.

Update 2026-12-04 03:20, resolved: the freeze was caused by our own hourly cron. Vercel Hobby accounts allow daily cron jobs only, and an hourly expression is a configuration error that fails the entire deployment, not just the schedule. Vercel's failure email for commit bc80d60 (02:06) names it: "Hobby accounts are limited to daily cron jobs. This cron expression (0 * * * *) would run more than once per day." The hourly daily-brief entry from #303 was removed in #312, and the next deployment landed: `/api/version` reports commit fbedfff, environment production.

The earlier guesses in this item (a usage limit, a stuck queue, a GitHub incident) were all wrong. The lesson worth keeping: read the deployment's own failure notification before theorising, and check a plan's limits before shipping a config change.

## 2. Billing code (code side resolved)

`/api/billing/checkout` and `/api/billing/fawry/checkout` both return 503 with an Arabic "not enabled yet" message when their keys are absent, which is the case today. `/pricing` says the product is experimental and no payment is taken, and that is true.

Residual: `src/lib/billing/plans.ts` still carries placeholder prices. Before any merchant key is added, the prices and the `/pricing` copy must be real first, in that order.

Correction, 2026-12-07: this line used to say "three unused components sit in `components/billing/`". That was wrong when it was written. At the commit that wrote it (`e67769ef`, 3 December) three of the four files had real importers (`BillingTab` in the settings page, `UpgradeBanner` in `AppShell`, `CreditExhaustedBanner` in three dashboard pages) and only `TurnCounter` had none, which #471 referenced the next day. Today all four are imported. The only dead payment artifact found by a full sweep of every `.ts`/`.tsx` was the Stripe checkout route.

What that is worth: a "no references found" result is only as good as the glob it ran over. This one claimed three orphans where a correct sweep finds at most one, so it was probably scoped to `app/**` or to default imports only, and it was never re-run after the files were re-adopted.

## 3. Age requirement — resolved for the account holder, one residual rule

Google's Gemini API terms say: "You must be 18 years of age or older to use the APIs." The account holder meets that requirement, so the account itself is fine.

The same paragraph adds a second rule: the service must not be "directed towards or is likely to be accessed by individuals under the age of 18". Kalmeron is a founder tool, not a product aimed at minors, but marketing copy and any school or student outreach should stay clear of that line. Reviewed 2026-12-03 against https://ai.google.dev/gemini-api/terms. Checked the same day: neither `messages/ar.json` nor `messages/en.json` contains any student, school or university targeting, so the public copy stays clear of that line.

## 4. Code scanning configuration

GitHub reports a failing check named "CodeQL: 1 configuration not found" on pull requests. The CodeQL analysis workflow itself passes. Fixing it needs repository settings access (Settings → Code security); the automation token has Contents and Pull request write only, no security scope.

**Checked again 2026-12-15 (eight PRs merged that night).** The same message reads
`neutral` on the commits already on `main` (#676, #677, #679, #680, #681) and
`failure` on the PRs opened afterwards, with both `Analyze (actions)` and
`Analyze (javascript-typescript)` green in every case and no finding reported. So
the red check is the repository's configuration state, not the diff: this repo
runs an advanced CodeQL workflow for two languages while a second, default-setup
configuration appears to be expected as well. Nothing in a branch can change it.
Until he opens Settings → Code security and settles whether default or advanced
setup is the one in use, PRs are merged with every substantive check green and
this one red, which is the owner's call recorded here rather than a rule bent in
silence.

## 5. Signup funnel stage (resolved in code)

`/api/auth/mark-signup` existed but nothing called it, so the first funnel stage was always zero. `contexts/AuthContext.tsx` now calls it once when Google returns a brand-new account (popup and redirect flows). Residual: nobody has watched the number move in production yet, because that needs a real sign-up.

## 6. Output quality review

Nothing in the repo has been read end to end by a person for quality. The audit asked for a review of ten real outputs; that is a human judgement, not a test. Until it happens, every claim about output quality stays out of the marketing copy.

## 7. Name, logo, domain

The product name lives in `src/lib/brand.ts` and the locale files. `scripts/rename-brand.mjs` exists for a rename. A new name, logo file and domain are all owner decisions. No domain is being bought for now (owner's instruction, 2026-12-03), so the site stays on the `vercel.app` address and the rename gets more expensive the longer copy accumulates.

## 8. Frozen features (resolved)

`docs/FROZEN_FEATURES.md` now matches the tree: 0 routes still frozen, 2 restored (`/mistake-shield`, `/legal-templates`), 21 whose code had already been deleted. Decided 2026-12-03: they stay reachable but unlinked from the nav. The nav was deliberately shrunk, and neither route has been reviewed by a person yet. Reversible by adding them back to the nav config.

## 9. Payment and tax questions

Egypt Calc covers income tax, VAT and social insurance rates, and the legal corpus covers Egyptian law. Whether the numbers and citations are current is a question for an accountant or lawyer. The app says so in its own disclaimers, and that is as far as code can go.

## 10. A personal Gmail address is published on four pages

`src/lib/site.ts` sets `CONTACT_EMAIL = "abdalrahman32008@gmail.com"`, and `/pricing`, `/contact`, `/privacy` (twice) and `/terms` render it. It is the only personal contact detail in the repo; the phone numbers in tests are placeholders.

That is a live, public, personal address, so it is the owner's call, not mine. Options: keep it (a founder tool with one visible address reads as a small honest product), or swap it for a role address (`hello@`, `support@`) on a domain he owns. Nothing has been changed.

Open question on this item: a second address, `dahaliz.tupe@gmail.com`, appears
in the owner's vault and shares a handle with the project's GitHub account.
Nobody has confirmed whether it is his. It appears nowhere in the repo, so the
four pages publish `abdalrahman32008@gmail.com` only.

## 11. `CRON_SECRET` for the scheduled jobs (resolved 2026-12-03)

The owner said yes, so the variable now exists in the Vercel project as a
Production secret with a generated random value. Production was redeployed and
the schedule authorises: `/api/cron/health-probe` with `Authorization: Bearer
<secret>` returns 200, with no header or a wrong value it returns 401.

One code fix was needed in the same pass (#199): Vercel Cron sends
`Authorization: Bearer`, and two routes only accepted `x-cron-secret`, so they
would have 401'd the very schedule that runs them. All seven scheduled routes
now accept either, and a test fails if a scheduled route stops accepting the
Bearer form.

Residual: the seven first prove themselves at their scheduled times (UTC:
health probe 01:00, backup 04:00, costs 05:00, credit reset 00:05, runway
alerts 06:00, weekly review Mon 05:00, restore drill 1st 03:00). Nobody has
watched a full cycle yet. `runway-alerts` will find nothing to send until email
is configured, which is why the calculator still says the alert is not enabled.

Update 2026-12-04: the health probe ran at 01:00 UTC and the status page still
said "no measurement yet". The cause was not the secret and not the schedule.
The page reads `_health/probe-summary`, and the probe route never wrote that
document: it logged its result and returned it to the caller only. Fixed in
#314, which also makes the page run a live check when no summary is stored, so
it never again shows an empty page while `/api/health` answers in under a
second. The first stored measurement will appear after the next 01:00 UTC run;
the live check covers the gap until then.

## 12. Signed-in walkthrough (auth fixed 2026-12-03; the walkthrough itself is still incomplete)

Resolved on 2026-12-03. The owner approved one signed-in run, and the two
settings that blocked it are now in place:

- Google Cloud Console -> APIs & Services -> Credentials -> OAuth 2.0 client
  `686711690176-6pvf5idhbs0arauhufqnl48gqf9q1ll4.apps.googleusercontent.com`
  -> Authorized redirect URIs now includes
  `https://kalmeron-two.vercel.app/__/auth/handler` alongside the existing
  `firebaseapp.com` entry. Console confirmed "OAuth client saved".
- Vercel Production: `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` is
  `kalmeron-two.vercel.app`, redeployed. `/firebase-messaging-sw.js` serves that
  value, so the auth iframe runs on our own origin.

What the run proved: sign-in completes through Google with no
`redirect_uri_mismatch`, and the session survives a full page load — after a
fresh navigation to `/dashboard` the app recognized the user and routed them to
`/onboarding` (step 1 of 7) instead of `/auth/login`. Signing out was followed by
`/dashboard` landing on `/auth/login?next=%2Fdashboard`.

Two bugs that run exposed, both fixed in #212:

- `/api/auth/logout` cleared `__session`, `session` and `firebase-auth-token`,
  but the marker cookie the client actually sets is `kal_session`, so the
  endpoint left the app looking signed in. It now clears `kal_session` too.
- Onboarding had no sign-out at all. The only sign-out buttons are in the
  dashboard sidebar and `/settings`, and `AuthGuard` sends every dashboard route
  to `/onboarding` while `profile_completed` is false, so a user who abandoned
  onboarding was stuck signed in with no way to switch accounts. The wizard now
  has an account row with the signed-in email and a sign-out button.

Still unverified, and they need another approved signed-in run that goes through
the seven onboarding steps: the dashboard interior, saving a plan to an account,
the share link, and company roles. The onboarding sign-out button itself is
code-reviewed and typechecked but not yet seen in production, for the same
reason.

Vercel quirk for whoever changes that variable: it cannot be edited in place. It
demands an emailed 6-digit code to reveal the value, and a public-prefixed
variable stored as type Secret cannot be saved at all. Each change is delete +
recreate as type Config, and the build must be retriggered after. Rollback is
the same shape with `kalmeron-two.firebaseapp.com`; `docs/AUTH_PROXY.md` has the
proxy and rollback, and the code side (`next.config.ts` rewrites,
`test/auth-proxy.test.ts`) landed in #206.

Partly mitigated on 2026-12-03 in #190: a visitor's last plan now survives the
sign-in reload, and the draft is keyed to the account that made it so a shared
browser cannot show one person's idea to another.

## 14. Template pages advertised a file format nothing produces (resolved in copy)

Resolved on 2026-12-03 in #192, as a copy change, not a build. No `.docx`,
`.xlsx` or `.pptx` is produced or served anywhere in the repo. Template pages
used to say "قالب DOCX" and the button said "احصل على القالب الآن", so a founder
could expect a download and find only text. The pages now say "المخرج المقترح"
(the intended output), state that no file downloads yet, and the CTA is about
building a copy with the assistant.

Decided 2026-12-03: no file export is built yet. Building branded `.docx`
output before the name and domain are settled means building it twice, and the
copy no longer promises a download. When it is built, legal and financial
templates come first, where a founder expects a document ready to sign.

## 15. The free guest allowance is shared by every visitor

`src/lib/plan/guest-cap.ts` caps anonymous plan generations at 100 per day and anonymous role runs at 40 per day, for the whole app, not per visitor. The counter lives in Firestore and fails closed, so the spend bound is real. The side effect: once the day's allowance is used, every visitor sees "انتهى الحد المجاني لليوم" until midnight UTC, and the number is not something the owner can tune without a code change (`GUEST_PLAN_DAILY_CAP` can be set as an env var, but that needs his account).

Decided 2026-12-03: keep the shared global cap. A per-visitor cap multiplies
the worst-case spend by the number of visitors, which defeats the purpose of a
spend bound. The cost is the one described above: a busy day closes the free
door for everyone until midnight UTC. `GUEST_PLAN_DAILY_CAP` and the role-run
equivalent still tune it from env vars, so the numbers are his to change
without a code change.

## 16. Pages whose copy was written ahead of the code

Fixed so far, each checked against the tree: the frozen-features inventory, the legal templates library (no downloads exist), the workflows page (15 workflows of 2-3 steps, not 50+ with 5-10 agents), the pricing page, and the encryption wording in the footer.

`/benchmarking` is now handled: its table is labelled as internal indicative ranges rather than MENA market data, and the model is forbidden from calling them market standards (#246). Every page that was frozen has been read and restored, so no page is hidden behind a redirect any more.

Still unread by a person: the dashboard pages, which are only reachable signed in. The copy has been checked against the code on every page I unfroze, but nobody has looked at the rendered result as a signed-in user since the auth fix.

## 17. CI jobs have no timeout (resolved)

Resolved by #416 and by the change that landed with this line. The owner granted
the Workflows permission on 2026-12-05, so the agent's token can edit workflow
files now. Every job in every workflow carries a `timeout-minutes`: install 10,
typecheck 20, lint 15, vitest 25, build 25, pdf-worker 15, CodeQL 45, gitleaks
10, dependency review 10, lockfile lint 10, OSV scan 10, Playwright 30. GitHub's
six-hour default can no longer be reached by a stuck install.

The two things that were blocked behind the same scope also landed in #416: the
`google/osv-scanner-action` ref moved from v2.2.4 to v2.7.1, which is why the
`--skip-git` flag is no longer in `scan-args`, and `services/pdf-worker` has a
`pytest` job in `ci.yml`.

The original write-up stays in git history: on 2026-12-03 the standalone Lint
workflow hung in "Install dependencies" for nine minutes on #205 and never
finished, and the fix was refused because the push token had no `workflow`
scope.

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
`health-probe` cron.

Corrected 2026-12-07: this line used to say the public page still showed no
measurement because `CRON_SECRET` was unset. That is no longer true. The live
page, read that afternoon, shows a summary timestamped 7 December 01:28, says
all systems are normal with 100% readiness over the last 2880 minutes, and marks
the scheduled tasks «محمي», which means the secret is set and the probe has
written at least once. What is still unproven is the same as before: nobody has
watched a full cycle of all seven schedules, and nothing watches the site
overnight between probes.

## 18. Two optional things that would make the product better, neither blocking

**A WhatsApp business number.** `/whatsapp-agent` is live and honest about it: with no number configured it says the connection is not open. To switch it on, a Twilio WhatsApp sender has to exist (a paid account) and `NEXT_PUBLIC_WHATSAPP_BUSINESS_NUMBER` has to be set in Vercel to that number. Then the code, the wa.me link and the webhook all work as written. Nothing else in the product needs it.

**The figures in Law 14 of 2025.** The legal and HR prompts now cite the law in force but deliberately do not state a notice period, severance formula, annual leave days, probation length or limitation period, because those were not verifiable from the source I read. Someone reading the Arabic text of the law (or a lawyer) could fill them in; until then those answers are vaguer than they used to be, but they are not wrong.

## 19. CI: the end-to-end job can hang, and the agent cannot clear it

On 2026-12-03 the end-to-end job sat `in_progress` with no update for twelve minutes on #251, and again on the retriggered run. Every earlier run that day finished in about two and a half minutes. Cancelling and rerunning both returned 403: the agent's fine-grained token has no Actions write scope.

Two ways to unblock, either is fine:

1. Cancel the stuck run in the Actions UI; the next push retriggers cleanly.
2. Add `Actions: write` to the agent's fine-grained token, and it can cancel and rerun itself.

This is the same shape as item 17: a CI fix that needs a scope only he can grant.

Measured 2026-12-09, because this item was being quoted as "the known hang" every time the job looked
slow: fifteen Playwright E2E runs on main, fourteen between 1.5 and 2.4 minutes and one at 7.2 (the #634
run). The 7.2-minute run finished green on its own and needed no cancel, so that one was a slow run, not a
stuck one, and calling it a hang was wrong. The 2026-12-03 case was real: twelve minutes, twice, cleared by
hand.

Every job in every workflow carries a `timeout-minutes` ceiling, and `test/ci-timeouts.test.ts` now fails
when a job is added without one or with a ceiling over an hour, so the worst case is bounded instead of
open. What is left here is only the part that needs him: the fine-grained token has no Actions write scope,
so the agent cannot cancel or rerun a run by itself.

## 20. The daily brief stays manual until there are real users (deferred by the owner 2026-12-04)

`/api/cron/daily-brief` exists and is safe to call by hand: it walks users in
pages of 200, sends only to the people whose chosen hour has arrived in their own
timezone, skips anyone whose channel has no credentials on this deployment, and
writes one delivery document per user per local day so a second run does nothing.
Four tests cover the hour matching, the timezone fallback and the day key.

He approved an hourly schedule on 2026-12-04 at 02:03 ("على الإضافة"). It was
added, and it broke every deployment: Vercel Hobby allows daily cron jobs only,
and an hourly expression is a configuration error that fails the whole
deployment. Removed again in #312, which is what restored deployments.

Hourly per-user delivery needs Vercel Pro, about 20 dollars a month. Asked on
2026-12-04, he said no: leave the daily brief manual for now. The reason written
here is the one he gave, and it holds: the feature cannot send anything until a
delivery channel has credentials (item 18), and there are no real users to send
to yet. Paying for a schedule before either exists would buy nothing.

Deferred, not dropped. Revisit when both of these are true:
- an email or WhatsApp channel is configured in production, so a brief can
  actually leave the building;
- there are real accounts whose chosen delivery hour matters.

Then the decision is one line in `vercel.json` plus a plan upgrade, and the
route already does the per-user hour matching and per-day idempotency.
Until then `/api/cron/daily-brief` stays callable by hand and
`test/cron-schedule.test.ts` records why it is unscheduled.

Hourly, because each user picked their own hour; the route decides who is due.
Until a delivery channel has credentials (`RESEND_API_KEY` or `SENDGRID_API_KEY`
for email, `WHATSAPP_ACCESS_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID` for WhatsApp),
every run reports `noDestination` and sends nothing — which is the honest state
today, and visible in the run summary rather than silent.

`test/cron-schedule.test.ts` still guards the list: a cron route is either
scheduled or written down as deliberately off, so none can quietly become dead
code that looks alive.

---

## 21. Nothing purges old chat history (the copy used to promise 90 days)

The public privacy page said the records kept after a deletion stay "no more
than 90 days", and the DPIA legal guide said chat history is "retained for 90
days by default". Neither was true. There is no cron job, Firestore TTL policy
or cleanup script that removes chat history or the legal records, so today both
are kept indefinitely.

What changed in this PR: both claims are gone. The privacy page now says the
consent ledger, the security/audit logs and the financial records are kept as
legal records with no automatic expiry, and it names the two real buttons
(`/settings/privacy` deletes the account, `/settings` deletes the data only).
The DPIA no longer claims a 90-day default.

**Decided by the owner 2026-12-05:** keep chat history until the user deletes it.
No retention window and no purge job. That is already what the pages say, so
nothing in the code or copy changes. Reopen it if a window is ever wanted: one
cron route under `app/api/cron/` plus a line in `test/cron-schedule.test.ts`.

One more gap worth knowing: the daily Firestore backup is not covered by user
deletion, so an old backup can still contain a deleted account until it rolls
over. The privacy page now says that instead of implying a clean wipe.

---

Checked at: `e570d60` (2026-12-17). Still true: the retention jobs in the tree are `purge-turn-costs` and
`turn-cost-retention` / `turn-record-retention` (cost and turn records), and `sweep-chat-turns` closes stale turn
records - it deletes no conversation. `chat_history` is read by the daily-brief generator and by the account
export/delete map; nothing removes it on a schedule.

## 22. Free-tier model providers may train on the prompts

The DPIA said chat history is "not used to train the underlying Gemini model",
pointing at an `excludeFromTraining: true` flag in `src/lib/llm/providers.ts`.
No such flag exists anywhere in the repo, and the provider behaviour depends on
the tier, not on a code setting.

What Google's Gemini API terms say today (fetched 2026-12-05,
https://ai.google.dev/gemini-api/terms): on the **unpaid** quota Google uses
submitted content and responses to improve its products and machine-learning
technology, and human reviewers may read API input and output; on the **paid**
quota it does not train on prompts and processes them under its Data Processing
Addendum. `src/lib/llm/providers.ts` deliberately prefers free tiers first
(Gemini free quota, OpenRouter `:free`, Groq free) to keep cost at zero.

So today, a user's chat text can reach an unpaid endpoint whose terms allow
using it to improve the provider's services. The PII redactor strips
identifiers before the call, but it does not change that.

**Decided by the owner 2026-12-05:** keep the free tiers. `/privacy` already says
a free tier may use the text to improve the provider's services. No billing is
enabled. Reversal (a spend decision): enable billing on the Gemini key or set
`KALMERON_PROVIDER_ORDER` to paid providers only.

The DPIA purpose-limitation line now states the tier distinction instead of the
nonexistent flag, and cites the terms page it came from.

---

## 23. There is no second factor on any account, including admin

The settings Security tab showed a 2FA toggle whose handler only set React
state and toasted "تم تفعيل المصادقة الثنائية"; nothing was stored and nothing
changed at sign-in. `/trust` claimed "TOTP لأدوار المسؤولين" on top of that.
Both are gone as of this change: the tab now says 2FA is not available yet, and
the trust page says the same.

What is true today: sign-in is Firebase Auth (email/password or Google), email
verification, and role checks on the server. An admin account is protected by
its password alone.

**Deferred by the owner 2026-12-05.** Firebase Auth multi-factor (TOTP) needs the project
upgraded to Identity Platform, which puts auth on the paid Google Cloud billing
path, so it waits. Until then the honest position is
the one now on the pages, and admin accounts should use Google sign-in with 2FA
enabled on the Google account itself, which is free and needs no code.

---

## 24. The guest identity salt is still the one in the repository

As of #502 a guest's daily allowance is tracked under two keys: the shared one
for the whole day, and a second one per identity, so a single visitor reloading
the demo can no longer take the whole allowance and lock everyone else out.

The identity is the caller's IP address, hashed with `GUEST_IDENTITY_SALT`
before it becomes a document id. That variable is **not set** in production, so
the hash uses the default string that ships in `src/lib/plan/guest-cap.ts`.
Anyone reading the repository can therefore turn a document id back into an
IPv4 address by trying the space, which is about four billion values.

Impact today is small: the document ids are only reachable with Admin SDK
access, and nothing exposes them. It is worth closing anyway, and closing it
needs no code and no deploy:

- Set `GUEST_IDENTITY_SALT` to any long random string in the Vercel project's
  environment variables (Production, and Preview if wanted). Changing it only
  re-keys the identity counters; the worst case is that identities get a fresh
  allowance once.
- Optional, same place: `GUEST_PLAN_IDENTITY_CAP` (default 10),
  `GUEST_ROLE_IDENTITY_CAP` (4), `GUEST_CHAT_IDENTITY_CAP` (20) tune the
  per-identity share. The shared ceilings (`GUEST_PLAN_DAILY_CAP`,
  `GUEST_ROLE_DAILY_CAP`, `GUEST_CHAT_DAILY_CAP`) are unchanged and stay the
  outer bound.

**Closed 2026-12-09:** the owner approved it and the variable is set in the
project's Production environment. The value is not written here, or anywhere
else in the repository; it lives only in Vercel. Every anonymous visitor's
per-identity key changed with it, so the per-identity counters started at zero
once and a visitor got a fresh per-identity allowance for the rest of that day.
The shared daily ceilings were untouched, so total guest spend did not move.
Reverting means removing the variable in Vercel and redeploying: deploying an
older build alone does not revert an environment change.

Checked at: `e570d60` (2026-12-17). The fallback is still in the tree: `src/lib/plan/guest-cap.ts:69` reads
`process.env.GUEST_IDENTITY_SALT || "kalmeron-guest-identity"`.

## 25. The referral programme is built, dormant, and must stay dormant until he says otherwise

`recordReferral` records `users/{uid}.credits_bonus = 500` for the invited person and
`rewardReferrerOnUpgrade` records `5000` for the referrer. Nothing in the repository reads that field.
The balance the product enforces is `user_credits` (`monthlyBalance` + `rolledOverCredits`), so no
referral has ever paid out. The referrer half also requires the invited person to upgrade to a paid
plan, and payments are off, so it could not fire at all.

The dashboard copy was corrected on 2026-12-07 (#544) to say the referral is recorded and the reward is
not connected to the wallet yet, and a test fails if the page promises a number again while nothing
consumes the field.

Decision, 2026-12-07: leave it unwired. Payments are off, the programme is dormant, and wiring the
referee half would hand out the only metered unit to people who never paid, on production, before the
programme has been decided.

If it is ever switched on, the constraint is recorded in `src/lib/referrals/manager.ts`: the grant goes
to `rolledOverCredits`, never `monthlyBalance`, because the nightly wallet reconcile clamps
`monthlyBalance` back to the plan limit and would erase a bonus within a day. It lands in the same
change that turns the programme on.

Correction, 2026-12-09 (#632): the page was fixed on 2026-12-07 but the rest of the path still claimed
payouts. `POST /api/referrals` answered "you got 500 extra credits", `recordReferral` wrote
`credits_bonus: 500` and marked the referee rewarded, `rewardReferrerOnUpgrade` wrote `5000` and marked
the referrer rewarded, and the stats panel reported `totalConversions * 5000` as credits earned. None of
it reached a wallet. The field is gone from the code, both reward flags stay false, the API answer says
the code was recorded and no credits were added, and the stats report zero. Marking the flags true was
also a trap for the future: once the grant is wired, a referrer already flagged as rewarded would have
been skipped.

## 26. A plan change keeps paid credits, in rollover (decided by him, 2026-12-07)

`applyPlanToUser` and the admin plan route used to write `Math.max(balance, newLimit)`. On an upgrade that
tops the balance up, which is intended; on a downgrade it never lowered anything, so a founder with 5,000
credits kept 5,000 against a free limit of 100, the screen showed 100/100 because it clamps the display,
and the nightly reconcile then wrote 100 over the stored 5,000. Four thousand nine hundred credits someone
paid for disappeared overnight with no message.

He chose (ب) on 2026-12-07: the excess moves into `rolledOverCredits` at the plan change, so paid credits
survive a downgrade. Implemented in `src/lib/billing/plan-transition.ts`, used by both writers
(`src/lib/billing/apply-plan.ts` and `app/api/user/plan/route.ts`), with the reconcile changed so it no
longer clamps rollover to the plan limit (clamping it would have eaten the moved credits the same night).

Tests: `test/plan-transition.test.ts` covers the founder-to-free case, the reconcile that runs after it, the
display agreeing with the enforcer, an upgrade still topping up, and an unlimited plan left untouched. One
existing reconcile test changed with it: it used to assert rollover was clamped.

Open residual: closed on 2026-12-07 by `b320f1fd` (#561). The charge path's plan-mismatch branch in
`consumeCredits` now uses `planTransition` for a real plan change, and the branch is gated on the stored plan
being a known plan. That gate is the fix for a worse bug than the one this item was about: a wallet document
with no `plan` field counted as a plan change on every single turn, so the balance was refilled to the plan
limit before each charge and never went down. A test in `test/wallet-delta.test.ts` fails on the old code with
97 -> 100 -> 99 and passes on the fix with 97 -> 96. What stays unproven: that this is the mechanism behind the
production reading of 100 of 100 after a paid turn. The `chat_charge` wallet delta and the `credits_read` line
shipped in the same commit are what settle that, on the next signed-in turn.

## 27. The wallet is the only gate (decided by him, 2026-12-07)

There used to be two gates for one message: the wallet, which resets 30 days after the account was created,
and a separate turn counter, which reset on the calendar month. A customer who signed up on the 20th had the
counter reset on the 1st and the wallet on the 20th, so using everything by the 5th left them refused with a
reset date of the 1st of the next month while the screen showed a full balance.

He chose (ب) on 2026-12-07: delete the separate turn counter for the chat path and let the wallet be the only
gate. He accepted the one-time reset of the turn counter that comes with the change; it is a deliberate
consequence, not a leak, and it hands out at most one month of extra turns once.

The refusal now comes from `consumeCredits` and names the wallet's own `monthlyResetAt`, for both the
`credits_exhausted` and the `daily_cap` branches. `test/wallet-only-gate.test.ts` pins it: the wallet's reset
date is the one in the message, a wallet with a credit still charges, and the chat route no longer contains
any reference to reserving or releasing turns.

The residual was closed in the same change on 2026-12-07, so there is no second gate left behind the flag:
`app/api/council/route.ts` charges the wallet (`consumeCredits` at `councilTurnCost` credits) and refunds that
charge when the council run ends with no answer; `/api/usage/turns` and `/api/user/credits` read the wallet, so
the number on screen is the number the route refuses on. `src/lib/llm/turn-budget.ts` stays as a library with
its own tests, but nothing under `app/` calls `reserveTurns`, `releaseTurns`, `readTurnBalance` or
`turnBudgetMessage`, and `test/wallet-only-gate.test.ts` asserts that absence so it cannot come back quietly.

## 28. A stopped answer is refunded even when it was already on screen (open question, 2026-12-07)

`app/api/chat/route.ts` refunds the charge whenever the client aborts, and the stop button aborts that same
fetch. So a customer who reads an answer and presses stop, or closes the tab before `done` arrives, pays
nothing for it. The old comment in `cancel()` said "nothing was delivered", which is only true when the abort
lands before the first `delta`.

The behaviour is unchanged: an aborted turn is still refunded. What changed on 2026-12-07 is that the abort
now logs `chat_aborted` with `deliveredChars`, the number of characters that actually reached the screen, so
the cost of that choice can be counted from the logs instead of assumed.

Decision taken on 2026-12-07 (by main, on his behalf, so he does not get a third question in one night): the
charge is refunded only when at most `ABORT_REFUND_MAX_DELIVERED_CHARS` (200) characters reached the screen. A
stop after that keeps the credit. The reasoning to keep beside the code: a stop before any real answer should
cost nothing, and a stop after the answer should cost a credit. An answer read for free because a button was
pressed is not a pricing policy, it is a hole, and the users who find it are the most expensive ones to serve.
The line is one named constant with a comment, so it is one edit if he wants it different. Payments are off,
so no customer is charged differently today, and the change is reversible on its own.

**Correction, 2026-12-08 (read-only, production evidence): the rule above never runs.** The refund lives in the
stream's `cancel()` callback, and that callback is not called when a visitor disconnects mid generation. Timed on
production: the phase event arrives at 1.0s, then the whole answer arrives as one `delta` together with `done` at
6.2s, so there is no partial answer to stop. Aborting at 1.96s and again at 4.8s left the wallet charged each time
(2,867 -> 2,866, 2,866 -> 2,865) with no `chat_aborted` line and no `chat_timing` line at all, which says the
invocation is torn down with the disconnect. #569 wired the request's abort signal into the same handler and
production disproved that too, so it was reverted in #570.

The decision itself is untouched: a stop before the answer should cost nothing, a stop after it costs a credit.
What is missing is a mechanism. The next attempt has to declare the stop from the client in a request of its own,
because only a fresh request reaches a live instance: `POST /api/chat/abort` with the turn's requestId, refunding
while the turn's record is still open. The 200-character threshold cannot be evaluated after the fact unless the
turn record carries how much was delivered, so that record has to be written when the turn starts.

## 29. One credit model, five writers, and a day of fixing the previous fix (read-only finding, 2026-12-07)

The day's loop log shows the shape plainly. One decision, "one credit is one message" (#514, 10:02), produced
five follow-ups in nine hours, each one an edge the previous change exposed:

- #523 12:05 one source of truth for the balance
- #527 13:07 the comparison copy stops promising a daily limit
- #549 19:33 a refund could push a balance past the plan limit
- #550 19:40 a downgrade burned paid credits instead of rolling them
- #552 19:48 the monthly reset ate rolled-over paid credits
- #556 21:58 the wallet becomes the only gate, after the turn counter disagreed with it

Every one was a real bug and every one was fixed in the right place. The pattern is that the wallet's
invariants are re-implemented in each writer: `src/lib/billing/credit-manager.ts` (`consumeCredits` and
`refundCredits`), `src/lib/billing/reset-scheduler.ts`, `src/lib/billing/plan-transition.ts`,
`app/api/chat/route.ts` (the refund path) and `src/lib/billing/reconcile.ts`. Each file decides on its own
whether a balance may exceed the plan limit, whether rollover is spendable, and what the reset date means.

The fix I would make, in its own PR when the money path is calm: a `src/lib/billing/wallet-rules.ts` that owns
those three answers as pure functions, with one test per invariant, and each writer calling it instead of
re-deriving it. The bugs above are then unrepresentable rather than individually patched. Not started, because
it is a refactor of the money path and #556 has only just merged.

Update, 2026-12-09: the module exists, and nothing calls it yet. `src/lib/billing/wallet-rules.ts` holds the
three answers as pure functions (`monthlyCeiling`/`clampMonthly`, `spendable`, `splitCharge`, `nextPeriod`)
with `test/wallet-rules.test.ts` pinning the edges this item lists. A sixth place had been deciding the
rollover question on its own and answering no: `src/lib/billing/balance-view.ts` clipped rollover at one
month's limit until #647.

The swaps are one writer per change, each with a characterization test that pins that writer's current output
over a table of wallets (empty, exact limit, downgrade with a large rollover, negative rollover, shortfall)
and must pass unchanged; the owner's condition on 2026-12-09 was that no table row may change, and that a row
which does change comes back to him rather than being re-baselined. Order: reset-scheduler, reconcile,
refundCredits, plan-transition, then consumeCredits last.

Decision taken, 2026-12-09 (his, and his to reopen): the refund keeps capping at the wallet's **stored**
`monthlyLimit`, not at the plan ceiling. `refundCeiling` in `wallet-rules.ts` names that rule and says why: a
wallet on the old ladder really was charged for its balance, so refusing it a refund would deny a real refund,
and the swap to the rules module is meant to change no behaviour. The known interaction, recorded here as his
to reopen rather than ours to fix: a refund into a stale-ladder wallet can raise it to 2,876 while the nightly
reconcile clamps it back to 100 the same night, so a credit appears and vanishes. That is the reconcile's
doing, and changing it is a change to the reconcile, not to the refund.

Decision taken, 2026-12-09 (his, and his to reopen): a wallet with no `monthlyLimit` at all is skipped by the
monthly reset, written to nowhere, logged as `monthly_reset_skipped_no_limit` with the wallet document id only,
and the rest of the batch still commits. Neither alternative was acceptable: writing 0 silently zeroes a
balance nobody can explain, and the behaviour before this (an `undefined` in the batch) made Firestore reject
the whole commit, so one malformed wallet took every healthy wallet down with it. `usersReset` now reports the
wallets actually reset. Tests: the skip row in the characterization table, and a two-wallet batch where the
healthy one is written, the malformed one is untouched, and exactly one warning is emitted.

Question left open by the last swap, 2026-12-09 (his, not ours): the old charge split subtracted a negative
bucket from the request, so a wallet at monthly -3 with 10 in rollover charging 5 took 8 from rollover and
wrote the monthly bucket to 0; `splitCharge` reads a negative bucket as empty, so the same wallet is charged 5
from rollover and the -3 stays as it is. No writer produces a negative bucket - a charge never exceeds its
bucket and the nightly reconcile clamps at zero - so this is a data-error path, and the new behaviour is the
one that leaves the error visible instead of quietly paying for it. The old behaviour is a guard in
`splitCharge`, not a change to the charge path, if he wants it back.

## 30. Six pages promised numbers the code does not produce (read-only finding, 2026-12-07)

Same class, six times in one day: `app/(dashboard)/settings/referrals/page.tsx` promised +500 and +5,000
credits while nothing read `users.credits_bonus` (#544), the comparison pages promised a daily limit the
enforcement no longer had (#527), `app/quality/page.tsx` claimed a continuous evaluation that no CI job runs
(#543), `app/status/page.tsx` presented three samples as 2,880 minutes of monitoring (#541), and the pricing
page still shows a ladder that cannot be bought (#530, kept deliberately).

The fix I would make: one test that scans the user-facing pages for credit numbers, percentages and durations
and requires each hit to come from the plans config, a declared-baseline constant, or a marker comment saying
why the number is written by hand. `test/plan-numbers.test.ts` already does this for the ladder; extending the
same idea to the other four surfaces would have caught all six before they shipped.

Done 2026-12-09 (#634), in the narrower form the tree actually needed. `test/number-claims.test.ts` scans
`src/lib/seo`, `app` and `components` for a digit next to a claim word (`رسالة`, `رصيد`, `credits`,
`messages`) and fails on any hit that is neither interpolated from the plans config nor declared with a
reason; a declaration that stops matching also fails, so the list cannot outlive what it was written for.
The eight hardcoded free-plan lines in `src/lib/seo/comparisons.ts` now come from
`PLANS.free.monthlyCredits`, so the public comparison pages cannot drift from the ladder.

What this does not cover: percentages and durations (uptime, accuracy, retention). There is no config to
derive those from today, so a scan would only record current copy as approved. That needs a declared
baseline first, and it is the next step if he wants the full guard.

Read on 2026-12-09 after shipping that guard: the comparison pages are retired. `next.config.ts` redirects
`/compare` and `/compare/:slug` permanently to `/pricing`, `/compare` is in `REDIRECTED_PATHS` so the sitemap
filters those URLs out, and `COMPARISONS` is imported by exactly two files - `app/sitemap.ts`, which filters
the result away, and the test. No page renders it. So the eight rows #634 made config-derived are dead data:
the change is honest and harmless, and it changed nothing a visitor sees. The guard still matters, because
it covers every surface that does state a number, and it covers the comparison data the day someone puts
those pages back.

If he wants the comparison pages back, that is a product decision, not a cleanup: the redirects are
permanent (a 301 is cached by browsers) and the data was written for pages that no longer exist.

## 31. NEEDS_HUMAN claims go stale because nothing dates the check (read-only finding, 2026-12-07)

#534 was a correction of a claim in this file that was wrong when it was written (three components described
as unused when three of four already had importers). #546 added a decision record because the constraint lived
only in a code comment. The file is the place a future reader lands, and a wrong sentence in it is worse than
no sentence.

The fix I would make: every item ends with a line `Checked at: <commit> (<date>)`, and a small script run in CI
fails when an item names a file that no longer exists or a symbol that is no longer in the tree. That turns
"the doc is probably still true" into a check.

Half of it shipped on 2026-12-09 (#637): `test/needs-human-paths.test.ts` fails when an item names a repo
path that does not exist. One path is deliberately absent and declared with its reason
(`src/lib/billing/wallet-rules.ts`, proposed in item 29 and never built), and a declaration that stops being
needed fails too, so the list cannot outlive what it was written for. Proved by appending a path that does
not exist and watching the test name it.

The larger half is still open: nothing dates a check. A `Checked at: <commit> (<date>)` line on every item
is the right shape, but it has to be earned one item at a time - writing thirty-six dates in one pass would
put dates on items nobody checked, which is the failure this item exists to prevent. Each cycle that
verifies an item can add its own line.

As of 2026-12-17 six items carry a `Checked at` line - 21, 24, 31's own neighbour 34, the CodeQL item, the
rate-limit ordering item and the firebase-admin item - and each was verified in the ticket that wrote it, by
reading the code or the run it names rather than by trusting the sentence above it. The rest still carry no date,
deliberately: a date on an item nobody checked is the failure this item exists to prevent.

## 32. The daily bucket is gone (decided by main on his behalf, 2026-12-07) and a question is left open

What production showed: one completed chat turn on a 100-a-month plan, and `/settings/usage` still read
«الرصيد الشهري المتبقي 100» and «مستخدَم هذا الشهر 0». `consumeCredits` spent the daily bucket first, and that
bucket was sized equal to the monthly limit, so it refilled every day: the plan's 100 a month behaved like 100
a day, in a bucket no screen displays. The same page showed 398 messages served in 30 days on that plan.

Decision (2026-12-07, main, because it changes what customers get): delete the daily bucket rather than reorder
it. A daily bucket equal to the monthly limit can never bind anyone the monthly one does not already bind, so
reordering would have kept a bucket that does nothing and two buckets to keep in sync - the shape that produced
five separate fixes today. The charge path now spends the monthly balance, then rolled-over credits. The daily
refill in `src/lib/billing/reset-scheduler.ts` is gone, the cron no longer calls it, and `daily-cap.ts` and its
test file are deleted. The old fields stay in stored wallet documents, untouched and unspent.
`test/monthly-first.test.ts` fails if a second bucket, an `enforceDaily` option or a `daily_cap` refusal ever
comes back into the charge path or any route.

Open question for him, not urgent: does he want a real daily ceiling for abuse - one that actually binds, sized
below the monthly limit and shown on the usage page? Today there is none, and the monthly wallet is the only
limit.

## 33. When the charge cannot be written: refuse, or serve and owe (his call, 2026-12-07)

`consumeCredits` throws when Firestore is unreachable. Until now that throw left the chat route entirely, so
the request died as an unnamed 500: the customer saw a generic error, nothing told them the balance was
untouched, and nothing in the log said how often it happens.

Shipped as the default (`b320f1fd` and the commit that follows it): a named refusal, `503 billing_unavailable`,
with a message that says the balance was not charged, `Retry-After: 30`, and a `chat_charge_failed` log line
carrying the reason. This changes what the customer sees, not what they get: the turn is still refused, as it
was before. `test/charge-write-failure.test.ts` pins it, including that no stream opens on that path.

**Decided 2026-12-08, by the owner through main: refuse.** Keep what shipped. A turn is not served when the
wallet cannot be written, the customer is told the balance was not touched, and the outage shows up as
`chat_charge_failed` lines instead of an unnamed 500.

Why refusing won: serving and owing would make an outage free service, and the debt would have to be recorded
somewhere that survives the same outage, which is a new collection and a new reconcile pass. That is a real
amount of machinery to add for an outage that has not happened yet.

What is left is not a decision but a count: the log line exists and nothing reads it yet. The next reader of
`chat_charge_failed` should be the status page or a daily tally, so "how often" stops being unknown.

This question is closed. If the refusal turns out to cost more than it saves, that is a new question with
numbers in front of it, not a reopening of this one.

## 34. A failing test in CI hides its own name (resolved by #572; re-verified 2026-12-17)

When a Vitest assertion fails, the run also crashes inside the reporter: `TypeError: Map.groupBy is not a
function or its return value is not iterable`, thrown from `vitest/dist/chunks/cli-api.js` while it prints the
failure summary. The failing test's name never reaches the log, and the step that would name it finds no
`test-results.xml` ("the run died before writing results"), so it exits 0 and says nothing.

Found the hard way tonight: #569's first CI run showed `Vitest: failure` with no test name, and the failing test
(`test/chat-timeout-contract.test.ts`, asserting a string that had moved to another file) was only found by
running the suites locally. The cost is not the red build, it is that the red build does not say what broke,
which is exactly the failure mode this repo keeps producing.

Cheap fixes, any of them: pin the runner's Node to the version the reporter expects, upgrade Vitest, or force a
plain reporter (`--reporter=basic`) so a failure prints even when the fancy one throws. Not done tonight.

Fixed the same night by #572 (the Vitest job runs on Node 22). Proof, not assumption: a throwaway PR (#574)
carried one deliberately failing test, the Vitest job failed, and its log named the file, the test, the
assertion (`expected 1 to be 2`) and the totals (`1 failed | 1125 passed`). The probe PR was closed unmerged and
its branch deleted.

Checked at: `e570d60` (2026-12-17). The Vitest job runs on Node 22 (`.github/workflows/ci.yml`, `node-version: "22"`
in that job, with the comment saying why), which is the fix #572 shipped. Nothing since has reported the reporter
crash: every failure I hit this week (#754, #757) printed the file, the test and the assertion.

## 35. Four schedules in the dashboard that nothing in this repo creates (named unknown, 2026-12-08)

Vercel's Schedules page lists four schedules for this project: `cleanup` (every hour), `daily-digest` (daily at
09:00), `trial-reminder` (once on Mar 3) and `sitemap-refresh` (Mondays). If a balance ever moves on its own,
this is the first thing to rule out, so here is everything known about them, and the one thing that is not.

What is known:
- They are not in the repo. `vercel.json` has a `crons` array of seven legacy Cron Jobs with different names and
  no `schedules` key, and nothing in the code creates a schedule: there is no `@vercel/schedules`, no
  `@vercel/queue`, and no SDK call anywhere.
- Per Vercel's own docs, a `path` or `function` target can only exist if it is declared in the project
  configuration, so by that rule these can only be queue-topic schedules, and this project has no queue consumer.
- The dashboard cannot load them: all four detail pages return "Unable to load this schedule. Please try again."
  on reload, and each says "No runs in this time range" for the last 12 hours.
- Nothing appears in the runtime log at their fire times (03:30 EET checked directly). That is weak evidence on
  its own, because Vercel cron delivery ran late twice that night (reset-credits 16 minutes late, health-probe 28
  minutes late) and because a target that logs nothing leaves no line.
- Schedules and legacy Cron Jobs can both be active at once; the migration docs say keeping both makes a route
  run twice per occurrence. That is not happening here as far as the log shows.

What is not known: the target of any of the four. The dashboard will not show it, the beta's schedules API
rejects every parameter set tried, and there is no Vercel token in the vault for `vercel schedules list`.

Decision (main, 2026-12-08): leave them, do not delete. A dashboard write on something we cannot identify is
worse than the mystery. If a wallet ever moves without a charge behind it, start here.

## 36. The stop button's answer claimed a refund when nothing moved (decided by main's backlog, 2026-12-09)

`POST /api/chat/abort` returned `{ refunded: true, verdict: "refund" }` whenever the claim
allowed a refund, and the wallet had not always moved: a turn that recorded no charge, and
a plan that does not count credits, both came back as `refunded: true`. The question was
put to him on 2026-12-08 ("should the response stop saying refunded when nothing moved")
and had no answer, so it was carried as backlog rather than as a blocker.

Before: `{ refunded: true, verdict: "refund" }`, one body for four different outcomes.
After: the same two fields with the same values, plus `refundVerdict` naming the case,
`moved` carrying what the wallet actually gave back, and one sentence. Nothing that reads
the old fields changes behaviour; the client ignores the body entirely today, so this is
for whoever reads the endpoint next and for the tests.

The sentence is the part that could be shown to a person, so it is the part that matters:
"refunded 1 credit" only when a credit moved, "nothing to refund: the turn recorded no
charge" when the record held zeros, "cannot say: this turn's charge was not recorded" when
the record has no charge detail at all.

Reversible on its own: one new file (`src/lib/chat/abort-response.ts`) and four call sites.
If he wants `refunded: false` when nothing moved instead, that is the same four lines, and
it changes what a client reads, which is why it was not done unasked.

## 37. Ticket #1 kept three of the four endpoints it named for deletion (2026-12-09)

The ticket listed `app/api/okr`, `app/api/hr`, `app/api/org-chart` and `app/api/daily-brief` as
"active with no UI pages" and asked for them to be deleted after checking for internal callers.

Checked before deleting anything: `rg` over `app/`, `src/`, `components/` plus the repository's own
`node scripts/api-callers.mjs` inventory. Three of the four do have callers, so only one was deleted.

- `app/api/hr` - no caller anywhere, and the HR page uses `/api/hr-ai` instead. Deleted.
- `app/api/okr` - called by `app/(dashboard)/plan/page.tsx` (`/api/okr/generate`). Kept.
- `app/api/org-chart` - called by `app/(dashboard)/departments/page.tsx`, and that page tells the
  visitor the same roster is available as JSON on that path for external consumers. Kept.
- `app/api/daily-brief` - called by `src/components/dashboard/SmartHubSection.tsx` and, with
  `/preferences` and `/send`, by `app/(dashboard)/notifications/_daily-brief-card.tsx`. Kept.

Deleting the three would have broken three pages at runtime, and the API-reference test only catches
a missing route on the next run, not on the visitor's screen. `docs/API_CALLERS.md` is regenerated and
now lists zero orphans: every route in the tree is called from the app, called by cron, called by a
third party, or deliberately callerless with the reason written down.

If he still wants them gone, the smallest version is a separate ticket: remove the three pages' calls
first (plan generation, the department roster, the daily-brief card), then the routes, then the pages.

**Checked again (Ticket #5, Task 3, 2026-12-09), and the answer is the same.**

- The base `/api/okr` route had no caller at all: the plan page calls `/api/okr/generate`, a different
  route that stays. It was deleted; the route count went from 162 to 161.
- `/api/org-chart` is the departments page's own data source and is declared deliberate public
  metadata in `scripts/api-callers.mjs`. Removing it means rewriting that page's data layer and
  breaking a documented external contract, for an endpoint that serves no user data and is
  rate-limited at 30/minute.
- `/api/daily-brief`, `/send` and `/preferences` require a verified Firebase token, carry a per-user
  rate limit, and drive the dashboard tile and the notifications card. They are neither orphans nor
  unguarded.

So the ticket's premise - legacy endpoints with no UI pages and unguarded attack surface - holds only
for the base OKR route. The other two are live features, and deleting them removes them from the
product: the department roster has to be imported in process from the hierarchy module, and the
daily-brief card and tile have to be taken out of the dashboard and notifications. That is a product
decision for the owner, not a cleanup step.

## 38. RESOLVED 2026-12-09 (Ticket #3): the fixed panel is 3 credits, the dynamic council is 1 per agent

Ticket #2 asked both council routes to charge "1 credit per requested agent". `/api/council/stream` had
charged nothing; `/api/council` charged `councilTurnCost()`, which is 3 by default and tunable with
`KALMERON_COUNCIL_TURN_COST`.

Both now charge `councilCredits(agentCount)` from `src/lib/billing/council-cost.ts`: one credit per
agent, capped at 5 agents, so a full council session costs 5 and a single-agent call costs 1.

Two consequences worth his word:

- A council session is now **cheaper** than before for the single-agent route (1 instead of 3) and
  **dearer** than before for the stream route (up to 5, where it was free). If the intended price was
  "a council is 3 credits", the number to change is `COUNCIL_CREDITS_PER_AGENT`, one line.
- `KALMERON_COUNCIL_TURN_COST` no longer affects either council route. It still exists and is still
  tested in `test/turn-budget.test.ts`; nothing in the app reads it for pricing now. Either delete it or
  wire it back as the per-agent price, his call.

Also recorded: `/api/council` has no agent list in its body - it runs exactly one agent per request -
so "cap requested agents at 5" has no list to cap there. The ceiling applies to `/api/council/stream`,
which does take a list.

**Resolution (Ticket #3, Task 1).** The architect ruled: keep `COUNCIL_CREDITS_PER_AGENT = 1` for the
dynamic `/api/council/stream`, and restore `/api/council` to a flat `FIXED_COUNCIL_CREDITS = 3` because
that route runs the fixed multi-expert panel rather than pricing the one agent its body names. Both
constants live in `src/lib/billing/council-cost.ts`. `KALMERON_COUNCIL_TURN_COST` is still not read by
either route; the per-turn knob stays inert, which the ruling accepted.

## RESOLVED (verified 2026-12-17): the CodeQL configuration that named a workflow file the repository did not have

Every pull request carries one CodeQL check that fails in about five seconds with
`1 configuration not found — Actions workflow (security.yml) → security.yml:codeql`.
The repository's real analysis is `.github/workflows/codeql.yml`, which runs and passes; the failing
check is a code-scanning configuration stored in the repository settings that points at a workflow
file nobody can find, not in the tree and not in the history of any branch.

Why it matters beyond the one check: a red check on every PR is how a team learns to ignore red.

What was tried: restoring a `security.yml` under `.github/workflows` with the job id the configuration
names (`codeql`), the same pinned action commits as the advanced workflow, the repository's own
`codeql-config.yml`, and its own upload category so the two analyses do not overwrite each other. The
push was refused: `refusing to allow a Personal Access Token to create or update workflow ... without
workflow scope`. The automation token has no `workflow` scope, so the file can only come from a token
that has it, or from the GitHub UI. Until then the check stays red on every pull request.

If the check still fails after this file lands, the configuration is not workflow-backed after all and
the fix is in the repository settings: Settings → Code security → Code scanning → delete the
configuration that references `security.yml`. That screen needs the owner's account.

**Resolved by #699** (`8eb3b29`): `.github/workflows/security.yml` is in the tree, carrying the job id the stored
configuration names and uploading under its own category so it does not overwrite `codeql.yml`.

Checked at: `e570d60` (2026-12-17). On #758 the CodeQL check answers `pass` in 1m57s and the second entry is a
`skipping` duplicate; the five-second `1 configuration not found` failure that used to sit on every pull request
is gone. What is not proven: the settings screen was never read, so this says the check is green, not that the
stored configuration was deleted.

## Rate limiting runs before authentication and keys on the address, not the caller

`guardedRoute` rate-limits at step 1 and authenticates at step 2, so the bucket is the
client address (or a caller-supplied `X-Forwarded-For` where the proxy appends instead of
overwriting). Three consequences, none of them measured yet:

- Two people behind one office or carrier NAT share a bucket, and one of them can spend it.
- An authenticated caller who changes address gets a fresh bucket, so the limit is not a
  limit on the account.
- API-key callers fall back to the address bucket, because the principal helper verifies
  Firebase ID tokens only and a `kal_live_` key is not one.

Reordering means authenticating first, which makes every request pay for a token
verification (and a Firestore read for an API key) even when it is about to be rate-limited
out — the exact traffic a rate limiter exists to stop cheaply. That trade needs numbers
before it is made:

1. Requests per minute that arrive without any credential, and their share of total.
2. Current 429 rate per address versus per authenticated user, from the route-timing and
   rate-limit logs over a week.
3. The p95 cost of `verifyIdToken` and of `verifyApiKey` on production hardware, so the
   added latency per unauthenticated request is known rather than assumed.
4. How many distinct addresses share one authenticated account today (the NAT case), and
   how many accounts share one address.

With those, the choice is between authenticating first, keeping the address limit as a
coarse outer bound with a per-principal limit inside it, or keying the existing limit on a
signed cookie set after sign-in. Left as-is on the owner's instruction on 2026-12-15.

Checked at: `e570d60` (2026-12-17). The order is still the one described: in `src/lib/security/route-guard.ts`,
`rateLimit` is called before `verifyAuth`, so the bucket is the address, not the caller. Nothing here measures
the consequences; the numbers a decision needs are in #713.

## Refunds and disputes: recorded and flagged, never an automatic downgrade

Decided by the owner on 2026-12-15. Stripe's `charge.refunded`, `charge.dispute.created`
and `charge.dispute.funds_withdrawn` (and the equivalent Fawry reversal states) do not
change a customer's plan. Each one:

- writes an `admin_review` document with the event, the provider object, the amount, the
  currency and the customer, `status: 'open'`, `policy: 'no_automatic_downgrade'`;
- stamps `paymentReversedAt` and `paymentReversedReason` on the user document so the state
  is visible without reading the review queue;
- logs `stripe_payment_reversed_for_review`.

The reason it is not automatic: a dispute can be a bank action on a stolen card, filed
before the customer has spoken to anyone, and cutting access on that signal harms a paying
customer more than it protects the business. The review queue is where a human decides.

What is still open: nothing consumes `admin_review` yet — there is no admin screen and no
alert, so an item sits there until someone looks. A review surface (or a daily digest of
open items) is the next piece if the owner wants these acted on.

## firebase-admin 14: held at 13.x until a preview deployment proves it

Dependabot opened PR #672 (13.10.0 to 14.6.0) because this file's ignore list had
two `ignore:` keys in the same block and the second replaced the first, dropping the
firebase-admin hold. That is fixed: one key, six entries, and `test/dependabot-config.test.ts`
fails if a second key appears again.

The hold itself is the open question. In November a firebase-admin 14 bump passed every
CI job and then returned 500 on every route that loads the SDK on Vercel
(`ERR_REQUIRE_ESM` out of `jose`, which ships ESM only). Measured on 2026-12-15 against
14.6.0: `jose` is still ESM only (6.3.1, no CJS export), and `require('firebase-admin/app')`
plus `require('firebase-admin/firestore')` both load clean under Node 22.24, because
`require(ESM)` is on by default from 22.12. So the blocker is the runtime the deployment
runs, not the package.

What would settle it, and what it needs from the owner: a preview deployment of the bump
(`gh pr checkout 672 && gh pr create` on a fresh branch, or reopen #672 as a draft) and
`node scripts/smoke.mjs <preview-url>` against it. `next.config.ts` does not list
firebase-admin in `serverExternalPackages`, so Next bundles it, which is the surface the
November failure came from; a preview is the only place that surface exists. Nothing is
merged and nothing is deployed until that run passes.

Checked at: `e570d60` (2026-12-17). Still held: `package.json` has `"firebase-admin": "^13.10.0"` and
`.github/dependabot.yml` still ignores major updates for it, with the `jose`/`ERR_REQUIRE_ESM` reason recorded
there.

## The `lite` and `flash` tiers name the same model

`src/lib/model-ids.ts` gives both tiers the id `gemini-3.5-flash-lite`. The comment there
says the old `gemini-2.5-flash` and `gemini-2.5-pro` now route to `gemini-3.5-flash-lite` and
`gemini-3.8-flash`, so this may be deliberate. Two things follow from it either way:

- The price table had one row per tier, keyed by model id, so the `flash` row (0.3 / 2.5 per
  million) and the `lite` row (0.25 / 1.5) collided and the later one won: every call on
  either tier was costed at the `lite` rate. Fixed in the table itself (one row per id, with
  a test that fails if two tiers ever collide again), but the collision in the model ids is
  still there.
- If `flash` is meant to be a stronger, dearer model, its id needs its own value and its own
  price row; if it is meant to be the same model, the two tiers are one tier and the plan
  copy that sells them apart is the thing to look at.

The owner decides which; nothing in the code can tell which was intended.

# What needs a human

Things the code cannot settle: accounts, settings, money, legal exposure, or a judgement call about what the product is. Each item says what is blocked, what I checked, and what the smallest decision looks like.

Last reviewed: 2026-12-03 (late evening, against the live site and the tree).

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

## 12. Signed-in walkthrough: one Google Cloud setting is missing

Tried again on 2026-12-03 with the owner's explicit approval for one run on
`abdalrahman32008@gmail.com`. It failed at Google, before any account was
chosen:

    Access blocked: This app's request is invalid
    Error 400: redirect_uri_mismatch
    redirect_uri = https://kalmeron-two.vercel.app/__/auth/handler

That is the missing piece. With `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` set to our
own origin, Firebase sends the OAuth callback to our origin, and that callback
is not registered on the Google OAuth client. Firebase's Authorized domains list
(the setting that was already in place) does not cover OAuth redirect URIs; they
live on the client in Google Cloud Console.

Production was rolled back the same hour: the variable is back to
`kalmeron-two.firebaseapp.com`, the deployed app serves that value again, and
sign-in behaves as it did before. No session was created and no account data
was read.

**The one setting needed:**
Google Cloud Console -> APIs & Services -> Credentials -> OAuth 2.0 Client IDs ->
Web client `686711690176-6pvf5idhbs0arauhufqnl48gqf9q1ll4.apps.googleusercontent.com`
-> Authorized redirect URIs -> add `https://kalmeron-two.vercel.app/__/auth/handler`
(keep the existing `firebaseapp.com` URI).

After that, the switch is: set `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` to
`kalmeron-two.vercel.app` in Vercel Production, redeploy, and rerun the
walkthrough. `docs/AUTH_PROXY.md` has the proxy and rollback; the code side
(`next.config.ts` rewrites, `test/auth-proxy.test.ts`) landed in #206.

Vercel quirk for whoever does it: this variable cannot be edited in place. It
demands an emailed 6-digit code to reveal the value, and a public-prefixed
variable stored as type Secret cannot be saved at all. Each change is delete +
recreate as type Config, and the build must be retriggered after.

Still unverified until the walkthrough runs: the dashboard, saving a plan to an
account, the share link, company roles.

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

Open product question, unchanged: whether to build real file downloads. That is
a feature, not a fix, and it is worth doing for the legal and financial
templates first, where a founder may expect a document ready to sign.

## 15. The free guest allowance is shared by every visitor

`src/lib/plan/guest-cap.ts` caps anonymous plan generations at 100 per day and anonymous role runs at 40 per day, for the whole app, not per visitor. The counter lives in Firestore and fails closed, so the spend bound is real. The side effect: once the day's allowance is used, every visitor sees "انتهى الحد المجاني لليوم" until midnight UTC, and the number is not something the owner can tune without a code change (`GUEST_PLAN_DAILY_CAP` can be set as an env var, but that needs his account).

For a demo that is arguably right, since it bounds spend at the price of one busy day closing the door. The alternative is a per-visitor cap plus a global ceiling, which spreads the allowance but lets one visitor use more. This is a product and money decision, so it is his.

## 16. Pages whose copy was written ahead of the code

Fixed so far, each checked against the tree: the frozen-features inventory, the legal templates library (no downloads exist), the workflows page (15 workflows of 2-3 steps, not 50+ with 5-10 agents), the pricing page, and the encryption wording in the footer.

Still unread by a person: the dashboard pages, which are only reachable signed in. `/benchmarking` in particular presents model output as "MENA data" and "how comparable companies perform", and its backend is a model call, not a dataset. It is frozen today (307 to /dashboard), so nobody sees it, but if it is ever unfrozen the copy needs the same treatment as the workflows page.

## 17. CI jobs have no timeout, and the fix needs a token scope only he can grant

On 2026-12-03 the standalone Lint workflow (`.github/workflows/lint.yml`) hung
in "Install dependencies" for nine minutes on #205 and never finished. GitHub's
default job timeout is six hours, so one stuck npm install blocks that pull
request for hours while everything else on it is green.

The fix is six one-line additions: `timeout-minutes` on every job that lacks
one (install 10, typecheck 20, lint 15, vitest 25, build 25, CodeQL 45,
gitleaks 10, dependency review 10, lockfile lint 10; Playwright already had 30).
It is written and committed, and the push was refused:

    refusing to allow a Personal Access Token to create or update workflow
    `.github/workflows/ci.yml` without `workflow` scope

The agent's push token has no `workflow` scope, so no agent can land changes to
`.github/workflows/*`. Two ways to unblock, either is fine:

1. Add the `workflow` scope to the GitHub token the agent pushes with (or mint
   a token that has it and store it in the vault), then the agent re-sends the
   commit.
2. Apply it by hand: add one `timeout-minutes:` line under each job's
   `runs-on:` in `ci.yml`, `lint.yml`, `codeql.yml`, `gitleaks.yml`,
   `dependency-review.yml` and `lockfile-lint.yml`.

Nothing else is blocked by this. It only makes a hung runner visible as a failed
check instead of a spinner.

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

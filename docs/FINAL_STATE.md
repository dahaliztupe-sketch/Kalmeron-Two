# Final state, updated 2026-12-22

Development resumed 2026-12-22 on the owner's instruction after the 2026-12-09 stop. Improvement wave 1 (single /validate journey, simplified nav, title de-duplication, touch targets, personal email removed from pricing) is in draft PR #766, unmerged and unpublished; waves 2-4 continue on the same branch. Everything below the 2026-12-09 snapshot remains the production record until that PR merges and deploys.
This file is the one place that says what the project is right now: what runs,
what does not, how to run it, what was decided, and what is left open. Read it
before anything else. `NEEDS_HUMAN.md` remains the list of open decisions, and
`LOOP_LOG.md` remains the record of what each merged pull request changed.

## 1. What is live

- Production: `https://kalmeron-two.vercel.app`, deployment `dpl_Gy5VMHkAgvx2bTUjby3UfyufCqVv`,
  commit `720f137f` on `main`. `/api/version` reports the commit and deployment id,
  so it is the first check after any deploy.
- The revert target for the last batch is the same deployment that was live before
  it; Vercel keeps every deployment, so a rollback is "promote the previous
  deployment" and needs no rebuild.
- Verified on production that day: `/api/version`; the home page; the chat page
  signed in as the QA account with one real turn charged (94 -> 93 credits, one
  credit from the monthly bucket, rollover untouched); `/api/user/credits` for the
  same account; `/api/cron/ledger-consistency` returning `trustworthy: true` with
  four checks passing.
- Google sign-in works in production. The guest demo works behind per-identity and
  per-day caps.

## 2. What is built but not live, or not configured

- **Payments.** Checkout returns 503 until `STRIPE_SECRET_KEY` exists. The EGP and
  USD numbers on the paid plans are proposals, not prices anyone can pay. No card
  is charged by this application today.
- **Email.** Outbound mail needs a provider credential; without it the notification
  paths log and skip.
- **Scheduled jobs.** `vercel.json` carries the plan's cron allowance; several
  maintenance routes exist to be called by a runner rather than scheduled.
- **Python services** (pdf-worker, egypt-calc, llm-judge, embeddings-worker) run
  only when their containers are started; nothing in production depends on them
  being up.
- **Referral programme.** Built, dormant, unwired, and meant to stay dormant until
  the owner says otherwise (NEEDS_HUMAN item 25).
- **Neo4j, E2B, and the optional integrations** are configured nowhere.

## 3. How to run it

```
node --version          # Node 20+; the app is Next.js 16 on React 19
npm ci
npm run dev             # http://localhost:5000
npm test                # vitest, 1430 tests
npm run typecheck       # tsc --noEmit
npm run lint            # eslint, zero warnings allowed
npm run test:e2e        # playwright; needs a running app
```

Environment variables are names only here, never values: `NEXT_PUBLIC_FIREBASE_*`,
`FIREBASE_ADMIN_SDK_*`, `FIREBASE_SERVICE_ACCOUNT_KEY`, `GEMINI_API_KEY`,
`CRON_SECRET`, `ADMIN_EMAILS`, `PLATFORM_ADMIN_UIDS`, `GUEST_IDENTITY_SALT`,
`KALMERON_USER_MODEL`, and the `STRIPE_PRICE_*` set. `docs/SECRETS_ROTATION.md`
says which rotates how and what breaks when one is missing.

Deploying: push to `main`, or trigger a deploy hook, then read
`/api/version` until the commit matches. `docs/DEPLOY_VERIFY.md` is the
surface-by-surface pass to run afterwards, with the rollback target.

## 4. Architecture in one page

- **App.** Next.js 16 App Router, TypeScript, Tailwind 4, Arabic-first UI.
- **Auth.** Firebase Auth with Google, plus a proxy on our own origin
  (`docs/AUTH_PROXY.md`).
- **Data.** Firestore. `docs/firestore-schema.md` lists collections and fields.
  The wallet lives in `user_credits/{uid}`.
- **Credits.** One message costs one credit. A wallet holds a monthly balance and
  a rollover balance; rollover is spendable and uncapped, and is spent after the
  monthly bucket. `src/lib/billing/wallet-rules.ts` owns the four rules every
  writer used to re-derive: the plan's monthly ceiling, the clamp, the charge
  split, and the refund ceiling. The writers are the reset scheduler, the nightly
  reconcile, the refund, the plan transition and the charge; each was moved onto
  those rules one pull request at a time, behind a characterization table that had
  to stay unchanged.
- **Money paths.** `docs/MONEY_PATHS.md` lists every path touched on 2026-12-08,
  what proves each one, and which proofs are production-observed rather than
  test-only.
- **Observability.** Turn stage marks on the turn record, `/api/cron/turn-timing`,
  `/api/cron/ledger-consistency`, and `docs/ROUTE_TIMING.md`.

## 5. Decisions taken by the agent, and reopenable

Each of these is recorded with its date in `NEEDS_HUMAN.md` and can be reversed
with one word. The ones that matter most:

- The wallet is the only gate; the daily bucket left the charge path on 2026-12-07.
- A plan change keeps paid credits, in rollover, instead of burning them (owner's
  decision, 2026-12-07).
- The refund caps at the wallet's **stored** limit, not the plan ceiling (owner's
  decision, 2026-12-09), because a wallet on the old ladder was really charged.
- A wallet with no `monthlyLimit` is skipped by the monthly reset, logged by
  document id, and the rest of the batch commits.
- `ADMIN_EMAILS` matches on uid only. Log retention was dropped. Red turns are not
  backfilled. The abort path is bounded at one second, with the sweeper as the
  backstop. The homepage is not instrumented. Chat history is kept until the user
  deletes it. The twenty-sample floor for route timings stays twenty.

## 6. Known gaps, stated plainly

- **A refund can appear and vanish on a stale wallet.** A refund into a wallet
  still on the old ladder can raise it above the current plan's ceiling, and the
  nightly reconcile clamps it back the same night. That is the reconcile's doing;
  changing it is a change to the reconcile, and it is the owner's call (item 29).
- **A negative balance is treated differently than before.** The charge split now
  reads a negative bucket as empty instead of subtracting it from the request. No
  writer produces a negative bucket, so this is a data-error path; the old
  behaviour is a guard in `splitCharge` if he wants it back (item 29).
- **Two SEO routes are retired** (`/compare`, `/industries`) and the data behind
  them is untouched; that stays the owner's call.
- **No second factor** on any account, including admin (item 23).
- **Payments cannot be exercised end to end** in production, because no merchant
  credential exists. Everything about them is test-proven only.
- **The QA account is the only live identity used for verification**; the owner's
  own account is never used for checks.
- **Route timing under twenty samples is withheld**, so cold paths have no public
  latency number.

## 7. Provenance, honestly

Kalmeron-Two was built AI-assisted: most of its code, tests and documentation were
written by tooling working under the owner's instructions and reviewed through
pull requests with green CI, not typed by hand from scratch. That is the accurate
description and it should be the one used anywhere the project is described. The
repository's history, its pull requests and its loop log are the evidence.

## 7b. Release

`docs/RELEASE_CHECKLIST.md` is the release procedure: which Vercel variables are
load-bearing and what each one breaks without it, Firestore rules and indexes
before app code, the `/api/version` check that proves which commit is live, and
the five live smoke tests (guest cap, abort refund, council pricing, `turn_costs`
against `usage_daily`, and the owner's single real-card Stripe purchase and
refund). The Stripe step is the owner's alone.

## 8. To resume

1. Read this file, then `NEEDS_HUMAN.md` for open decisions.
2. `npm ci && npm test && npm run typecheck && npm run lint`.
3. Deploy through a deploy hook, verify `/api/version`, and run
   `docs/DEPLOY_VERIFY.md`.
4. Any change to a money path: write the characterization table first, with the
   expected values written out, and stop if a row moves.

# Runbook — Kalmeron Two

**Audience:** On-call engineer · **Update:** every quarter or after each incident.

---

## 0. Quick reference

| Channel | Where |
|---|---|
| Status board | `/status` (in-app) — live audit feed |
| Health endpoint | `GET /api/health` (no auth) |
| Health probe (cron) | `*/5 * * * *` → `/api/cron/health-probe` |
| Error tracking | Sentry project `kalmeron-prod` |
| LLM tracing | Langfuse → project `kalmeron` |
| Log search | Vercel logs + Pino structured JSON |

### Severity levels

| Level | Definition | Response time |
|---|---|---|
| SEV-1 | Login broken, payments broken, data leak suspected | 15 min, page on-call |
| SEV-2 | One agent down, p99 > 5 s, error rate > 5 % | 1 hour |
| SEV-3 | Cosmetic, single-tenant impact, workaround exists | next business day |

---

## 1. Scenario: Gemini / LLM provider outage

**Symptoms:** `/api/chat` returns 5xx; Sentry spike on `gemini.fetch_failed`; agent rate of `agent_run` audit drops to zero.

**Triage**
1. `curl https://generativelanguage.googleapis.com/v1beta/models -H "x-goog-api-key: $KEY"` — confirm provider side.
2. Open Google Cloud Status page; confirm regional outage.

**Mitigation**
1. In Vercel project env, set `MODEL_ROUTER_FORCE=fallback` to flip routing to backup provider configured in `src/lib/model-router.ts`.
2. If no backup is configured, post a banner via Edge Config key `banner.outage = true`.
3. Pause `/api/cron/red-team` to save quota: `vercel cron pause`.

**Recovery**
1. Once provider is healthy, unset `MODEL_ROUTER_FORCE`, redeploy or `vercel env pull && vercel deploy --prod`.
2. Replay queued requests from `dlq` Firestore collection (Temporal workflow `replayDlq`).

---

## 2. Scenario: Firestore quota / read storm

**Symptoms:** 503s from `/api/chat` and `/dashboard`; Sentry messages `quota exceeded`; Firebase Console shows red on Reads/sec.

**Triage**
1. Run `firebase firestore:usage` (locally with appropriate IAM).
2. Check the admin audit polling: `app/api/admin/audit/route.ts` is the only admin feed now, and a heavy client-side interval can cause storms in admin tabs.

**Mitigation**
1. Throttle the live events poll: set `NEXT_PUBLIC_EVENTS_POLL_MS=60000` in Vercel env.
2. Enable read cache: set `KV_REST_API_URL` + `KV_REST_API_TOKEN` so the hot reads route through KV (cf. `src/lib/cache/`).
3. If a single tenant is the cause, throttle their tier via `workspaces/{id}.rateLimitOverride = 5/min`.

**Recovery**
1. Verify reads/sec back below baseline.
2. Open a P1 ticket for the offending query path; add an index to `firestore.indexes.json` if it was an unindexed scan.

---

## 3. Scenario: Stripe webhook failures

**Symptoms:** Subscriptions not activating; `stripe.webhooks.signature_invalid` in logs.

**Triage**
1. Check `STRIPE_WEBHOOK_SECRET` in Vercel matches the secret currently shown in Stripe Dashboard → Webhooks.
2. Look at the raw event in Stripe → Webhooks → recent attempts.

**Mitigation**
1. If secret mismatch, rotate via Stripe dashboard, copy new value to Vercel env, redeploy.
2. Use Stripe CLI to replay missed events: `stripe events resend evt_…`.

**Recovery**
1. Confirm subscription state in Firestore `subscriptions/{userId}` matches Stripe.
2. Run reconciliation: `npm run -- script reconcile-subscriptions`.

---

## 4. Scenario: Sentry alert flood

**Symptoms:** > 500 events/min in Sentry; on-call paged repeatedly for the same error.

**Triage**
1. Identify the fingerprint in Sentry; group by release.

**Mitigation**
1. If the bug is on the latest release: roll back via Vercel → Deployments → Promote previous.
2. If the noise is non-actionable: add an `Sentry.ignoreErrors` entry in `sentry.client.config.ts` and ship a hotfix.
3. Create an alert mute window: 1 hour max, set a follow-up reminder.

---

## 5. Scenario: RAG accuracy drop

**Symptoms:** Eval suite (`npm run eval`) reports recall@5 drop > 10 % vs baseline; user complaints about hallucinated sources.

**Triage**
1. Compare embeddings dimension and model in `src/lib/embeddings.ts` vs the indexed vectors.
2. Check Langfuse traces for retrieved chunks — are they irrelevant or empty?

**Mitigation**
1. If a recent re-index broke things, restore previous index from backup snapshot.
2. Lower retrieval k temporarily: `RAG_TOP_K=3` env to reduce noise.
3. Disable agents that depend on RAG in `feature-flags` Edge Config until fix.

**Recovery**
1. Run full eval suite; require ≥ baseline recall before re-enabling.
2. Postmortem within 5 business days.

---

## 6. Scenario: Suspected data leak / cross-tenant read

**Treat as SEV-1 immediately.**

1. Page security on-call.
2. Capture evidence: Sentry + audit_logs entries by `requestId`.
3. Disable the offending route via Edge Config kill-switch (`flags.disable_route.{path}=true`) — handled by `proxy.ts`.
4. Notify legal within 24 h (GDPR/PDPL clock starts).
5. Open a private postmortem doc; do not discuss in public Slack channels.

---

## 6b. Scenario: a release does not reach production

**Symptom:** main has the change, CI is green, and the site behaves as before.

1. Ask the deployment what it is: `curl -s https://kalmeron-two.vercel.app/api/version`.
   It returns the commit, branch, environment and deployment id of the build
   that answered. If `commit` is not the commit you expected, the release did
   not land; stop looking at the code.
2. Trigger the deploy hook once: `curl -X POST "$(cat ~/.kalmeron/deploy-hook)"`.
   A 201 with a queued job id means the request was accepted. It does not mean a
   deployment exists.
3. Wait two minutes and check `/api/version` again. Cache-bypass with a query
   string; the CDN otherwise answers for the old build.
4. If the commit does not change, read the deployment failure notification
   before theorising. Vercel emails the account owner the build's own error, and
   that email has the cause in one line. A configuration error in `vercel.json`
   fails the whole deployment: on a Hobby account, a cron expression that runs
   more often than daily does exactly that, and every later merge inherits the
   failure.
5. Otherwise, stop triggering. Repeated triggers only queue more jobs. The
   remaining causes are outside the repository:
   - deployments paused by an account usage or spend limit (Vercel, Settings,
     Usage),
   - a build queue stuck behind a deployment that never finishes (Vercel,
     Deployments, newest entries and their logs),
   - the project's Git integration disconnected, so the hook has no new commit
     to build,
   - the free team near its Function Storage limit. Vercel warned the account
     owner on 2026-12-03 that the team had used 75% of the included free tier.
     Near the cap, deployments can queue for a long time or fail to start
     without a build error. Clearing old deployments or upgrading the plan is
     the owner's action, not something the repo can do.
6. Nothing in the repo can diagnose those. They need the Vercel dashboard or a
   Vercel token with read access.

Measured on 2026-12-04: hook fires at 07:03, 07:08 and 07:10 all returned 201
PENDING, `/api/version` still answered the previous commit at 07:16, and no
deployment-failure email arrived. That pattern (accepted, never built, no mail)
points at the queue or an account limit, not at the code.

While a release is stuck, keep merging to main. Every merge is a commit, CI
still runs, and the backlog deploys together once the block clears.

**Deploys are his to approve.** A hook fire reaches production, so no fire
without his explicit yes for that deploy. The Git integration is disconnected,
which means merging costs nothing and a deploy is always a deliberate act.

**Acceptance check for a deploy.** One `/api/version` call for the commit, then
one call per changed surface. For the template downloads (the outline fallback),
that is:

```
curl -s -D- -o /tmp/pd.md https://kalmeron-two.vercel.app/api/templates/pitch-deck-seed/download | head -3
head -1 /tmp/pd.md
```

Expect `200`, `content-type: text/markdown; charset=utf-8`, a `.md` filename in
`content-disposition`, and a first line that is the template's Arabic title. Do
the same for `go-to-market-canvas`. The deploy is done when both return the
outline; a 409 means the old build is still serving.

Do not fast-crawl the site to check links: on Hobby hosting those bursts return
429 and look like a real outage. Pace requests, or check a handful by hand.

---

## 7. Standard postmortem template

```
## Summary
## Impact (users, duration, $$ if any)
## Timeline (UTC)
## Root cause
## What went well
## What didn't
## Action items (owner, due date, P0/P1)
```

---

## 8. Dependency alerts that cannot be fixed yet (checked 2026-12-04)

GitHub's Dependabot banner on `main` reports 18 vulnerabilities (15 high, 3
moderate). `npm audit` locally reports 14 (1 high, 13 moderate). Both describe
the same thing:

- Every one is transitive inside the **firebase-tools** dev dependency. None is
  in the production bundle; `npm audit --omit=dev` is clean.
- The single high is `node-tar`. The installed version is 7.5.24 and the
  advisory covers `<= 8.0.1`, so no released version clears it today. npm
  reports a fix as available, then leaves the count unchanged after
  `npm audit fix` — there is nothing to upgrade to.
- The rest (`@google-cloud/pubsub`, `@opentelemetry/core`, `archiver`,
  `gaxios`, `google-gax`, `glob`, `minimatch`, `rimraf`, `exegesis`) come from
  the same CLI's dependency tree and need breaking upgrades inside it.

What that means in practice: `tar` here only parses archives the Firebase CLI
downloads or builds during a deploy. It does not touch user input at runtime.

Re-check with:

```
npm audit --omit=dev          # should stay clean; this is the one that matters
npm audit                     # the dev-only count above
npm ls tar                    # what is actually installed
```

Revisit when `firebase-tools` publishes a tree with a patched `tar`. Do not add
an `overrides` entry to force a `tar` major: the CLI's internals are not tested
against it, and a broken deploy is a worse outcome than an unreachable advisory.

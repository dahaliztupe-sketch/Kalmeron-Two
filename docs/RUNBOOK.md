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

## 6a. After every production deploy: smoke test, roll back on failure

Run `node scripts/smoke.mjs https://kalmeron-two.vercel.app` immediately after
promoting a deploy. It checks that pages answer 200 and that auth-protected API
routes answer 401, never 500. A 500 on `/api/health` or `/api/company/x` means a
server module failed to load on the platform (this happened with firebase-admin
14: CI green, production 500). If it exits 1, roll back at once: Vercel,
Deployments, previous deployment, Instant Rollback. Note that after an Instant
Rollback Vercel stops auto-promoting; a later deploy stays staged until you
promote it by hand.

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

## 8. Dependency alerts that cannot be fixed yet (checked 2026-12-05)

`npm audit` reports 14 moderate findings across the whole tree (0 high, 0
critical). `npm audit --omit=dev` reports 7 (1 low, 6 moderate). This section
says where they come from and why nothing here can be upgraded today, so the
same investigation is not repeated every time the banner changes.

**Production tree (`--omit=dev`), 7 findings.** All of them hang off
`exceljs@4.4.0`, which the XLSX template exports use
(`src/lib/templates/xlsx*.ts`, `app/api/rag/ingest/route.ts`):
`exceljs` -> `archiver` -> `archiver-utils` -> `glob` -> `minimatch`, plus
`zip-stream` and `rimraf`. `exceljs` 4.4.0 is the newest release and pins
`archiver@^5`, so the only "fix" npm offers is a downgrade to `exceljs@0.3.0`,
which is not a fix. Do not force a `glob` or `minimatch` major override here:
that path builds archives from server-generated paths, and a broken export is
worse than a pattern-matching advisory.

**Dev tree.** The rest come from `firebase-tools@15.38.1` (also the newest
release): `@google-cloud/pubsub`, `@opentelemetry/core`, `gaxios`,
`google-gax`, `exegesis`, and the same `glob`/`minimatch` pair. Two of them
have no reachable fix at all:

- `minimatch@9.0.9` (pulled by `glob@10.5.0`) needs `>=11.0.8` for
  GHSA-c859-jr93-m5j4 and GHSA-g3hv-75wg-m249, but `glob@10` requires
  `^9.0.4`.
- `glob@10.5.0` needs `>=13.0.7` for GHSA-3g3m-2fjr-6pw4, but
  `firebase-tools` pins `^10.5.0`.

Dependabot's security-update runs for `minimatch` and `glob` fail every week
for exactly this reason: their only path downgrades `firebase-tools` from
15.38.1 to 13.11.2. Those failures are expected; do not chase them, and do not
accept a `firebase-tools` downgrade to clear the count.

**`tar` is fixed.** `node-tar` was the one high-severity chain. The `overrides`
entry `"tar": "^8.0.2"` (PR #381) resolves it to 8.1.2 and cleared the highs;
CI has been green since. Earlier guidance in this file said not to add that
override. It was added, checked, and kept, because the alternative was leaving
15 high-severity advisories open. Remove the override once `firebase-tools`
ships `tar >= 8.0.2` itself, then re-run `npm ls tar`.

Re-check with:

```
npm audit --omit=dev          # production tree; 7 findings as of 2026-12-05
npm audit                     # whole tree; 14 moderate
npm ls tar                    # should show 8.1.2 through the override
```

## Production Readiness Review — 2026-12-22 (Agentman PRR framework)

| Dimension | State | Evidence / gap |
|---|---|---|
| Observability | Partial | Sentry/Langfuse/pino present; `x-request-id` now propagated into request headers for log joins |
| Alerting | Partial | `/api/health` returns **503** when a critical dependency is down (was always 200, so status-keyed monitors never fired); no paging route configured — owner decision |
| Runbooks | Present | This file; rollback = Vercel previous deployment (untested) |
| Capacity | Unknown | No load test; guest cap is shared daily limit |
| Resilience | Partial | Timeouts on health probes (3s); LLM fallback documented above |
| On-call | Solo | عبدالرحمن only; no rotation/escalation |
| Dependencies | Documented | Firestore, Gemini, optional sidecars report `not_deployed` honestly |
| Security | Partial | No 2FA; payment/email/WhatsApp unconfigured (503) |
| Documentation | Improving | AGENTS.md/FINAL_STATE corrected 2026-12-22 |

Golden signals not yet exposed as metrics (latency/traffic/errors/saturation) — next step before any paid launch.

# Release checklist

The order matters: Firestore rules and indexes first, then the app code, then the
checks that prove the deploy is the one you think it is. Doing the app code first
means a window where the app writes fields the deployed rules reject, and every
write in that window is lost.

Nothing here deploys anything. Production deploys are manual and need the owner's
explicit go-ahead each time.

## 1. Environment variables in Vercel

Set these in Production before deploying. A missing load-bearing variable is the
most common way a release looks healthy and misbehaves.

### Load-bearing (the app is wrong or unsafe without them)

| Variable | What breaks without it |
| --- | --- |
| `GUEST_IDENTITY_SALT` | Guest identity hashing falls back to a weaker path, so the per-identity guest cap (4/day) stops being a real bound. Use a strong random value (`openssl rand -hex 32`) and never rotate it without expecting every guest counter to reset. |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | The rate limiter falls back to per-instance memory, so a limit of N/minute becomes N/minute *per serverless instance*. Both must be set, or neither: half a pair is the same as none. |
| `API_KEY_HASH_PEPPER` | API key hashes stop being comparable across deploys; existing keys keep working only because they are stored hashed with the old pepper, and every rotation invalidates all of them. |
| `FIREBASE_ADMIN_PROJECT_ID` / `FIREBASE_ADMIN_CLIENT_EMAIL` / `FIREBASE_ADMIN_PRIVATE_KEY` | No Firestore, no auth: every route that touches a wallet, a turn or a memory answers 500. |
| `GOOGLE_GENERATIVE_AI_API_KEY` (or `GEMINI_API_KEY`) | No model calls at all. The gateway fails closed, so users see a retryable error rather than a free answer. |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | Checkout fails and, worse, paid webhooks are rejected, so a payment can be taken without credits being granted. |
| `PLATFORM_ADMIN_UIDS` | Admin routes (`require-admin`) refuse everyone, including the owner. |
| `CRON_SECRET` | Every cron route refuses every call, so retention, rollups and reconciliation silently stop. |

### Tunable defaults (safe to omit, but check the numbers are the ones you want)

| Variable | Default | What it controls |
| --- | --- | --- |
| `GUEST_CHAT_DAILY_CAP` | 100 | Guest chat turns per day, globally. |
| `GUEST_COUNCIL_DAILY_CAP` | 40 | Guest council runs per day, globally. |
| `GUEST_PLAN_DAILY_CAP` / `GUEST_ROLE_DAILY_CAP` | 100 / 40 | Guest runs of the plan and feature tools. |
| `LLM_GATEWAY_TIMEOUT_MS` | 60000 | Per-attempt model timeout. |
| `LLM_GATEWAY_MAX_RETRIES` | 1 | Retries per model call. Raising it multiplies spend on a bad day. |

`KALMERON_COUNCIL_TURN_COST` is still read by `src/lib/llm/turn-budget.ts` but no
route prices a council from it any more: the fixed panel is `FIXED_COUNCIL_CREDITS`
(3) and the dynamic council is `COUNCIL_CREDITS_PER_AGENT` (1) per agent, both in
`src/lib/billing/council-cost.ts`. Leave it unset; setting it changes nothing.

## 2. Firestore rules and indexes, before the app code

```bash
firebase deploy --only firestore:rules,firestore:indexes --project <project>
```

The app writes `turn_costs`, `chat_turns`, `usage_daily`, `usage_caps`,
`credit_transactions` and `whatsapp_conversations`. `firestore.rules` keeps every
one of those server-only (`allow read, write: if false`), which is correct: they
are written by the Admin SDK, not the client. `firestore.indexes.json` carries the
composite indexes the dashboards query; deploying the app first means those queries
fail with `FAILED_PRECONDITION` until the indexes finish building.

Wait for the index build to report ready in the console before moving on.

## 3. Deploy

Manual, from the owner's go-ahead. After it completes, prove which commit is
serving:

```bash
curl -s https://<host>/api/version | jq '{commit, ref, env}'
```

`commit` must be the SHA you meant to deploy. A 200 from `/api/health` proves
nothing: the old deployment answers it just as readily.

## 4. Live smoke tests

Run these in order. Each one is cheap; each one exercises a path that a unit test
cannot prove in production.

1. **Guest cap.** From a browser with no session, send 5 chat turns. The fifth
   should be refused with the guest-cap message, and the refusal must name the
   reset, not a generic error. Repeat from a different network: the second
   identity gets its own allowance, and the shared daily counter still moved.
2. **Authenticated turn and abort refund.** Sign in, note the credit balance, send
   one message, confirm the balance drops by one and `/api/version` still matches.
   Then send a second message and press stop before the first token: the credit
   must come back, and `turn_costs` must show the turn as `refunded` rather than
   `kept`.
3. **Council.** Run a council stream with 3 agents: 3 credits, not 1 and not 5.
   Run the single `/api/council` panel: a flat 3. A council that returns nothing
   refunds in full.
4. **`turn_costs`.** Open the newest document: `inputTokens` and `outputTokens`
   come from the provider, `costUsd` is a real number or the line says `unpriced`,
   and `usage_daily` for today shows the same tokens. If the two disagree, stop:
   that is the number the admin dashboard reports to the owner.
5. **Stripe, one real card (owner only).** Buy the smallest credit pack with a real
   card, confirm the credits land and `credit_transactions` records the purchase,
   then refund it immediately in the Stripe dashboard and confirm the refund is
   recorded. This step is the owner's; nobody else runs it.

## 5. Payments: the first real run

Neither payment path has ever run in production. Both are the only places that
grant a paid plan, so a mistake here either takes money and grants nothing or
grants twice. Run these in order, on the smallest plan, with a card the owner
controls.

### Stripe

1. `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are from the same mode (both
   test, or both live). A live key with a test secret rejects every real event
   with a signature error, which reads like an outage.
2. The dashboard endpoint is `https://<host>/api/webhooks/stripe`, subscribed to
   `checkout.session.completed`, `customer.subscription.created`,
   `customer.subscription.updated`, `customer.subscription.deleted` and
   `invoice.payment_failed`.
3. Buy the smallest pack with a real card, then check in this order:
   - `users/{uid}.plan` is the paid plan and `user_credits/{uid}` agrees with it;
   - `credit_transactions` records the purchase;
   - `stripe_events/{event.id}` exists with `status: "done"`.
4. Resend the same event from the dashboard. The answer must be
   `{"ok":true,"dedup":true}`, the plan must not change, and no second
   transaction may appear. A second grant means the guard is broken: roll back.
5. Refund in the dashboard and confirm the refund is recorded. A refund does not
   revoke the plan by itself; if the owner wants it revoked, that is a decision
   to write down, not a step to invent.

The contract step 4 proves: `stripe_events/{event.id}` is written as
`status: "processing"` before the work and marked `"done"` after it. If the work
throws, the marker is deleted and the route answers 500, so Stripe's retry
processes the event for real instead of being told "dedup" for an event that
never reached the customer. A claim left at `"processing"` for more than ten
minutes is treated as dead and taken over.

### Fawry

1. `FAWRY_MERCHANT_CODE`, `FAWRY_SECURITY_KEY` and the callback URL are set. On a
   partial setup the webhook answers 503 instead of granting.
2. The callback is `https://<host>/api/billing/fawry/webhook`.
3. Pay the smallest amount, then check `fawry_orders/{merchantRefNumber}` is
   `status: "paid"`, `payments/fawry_{merchantRefNumber}` exists once, and the
   plan landed on `users/{uid}` and `user_credits/{uid}`.
4. Send the same callback twice: the second answer is
   `{"ok":true,"idempotent":true}` and nothing is granted twice. A callback
   whose amount does not match the order is refused and marked
   `amount_mismatch`; it must never grant.

## 6. If something fails

Roll back the Vercel deployment to the previous one first, then read the logs. The
`/api/version` commit is the only trustworthy answer to "what is live", before and
after the rollback.

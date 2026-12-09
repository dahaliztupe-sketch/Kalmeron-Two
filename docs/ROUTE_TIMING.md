# Route timing: what we measure, and what we deliberately do not

Started 2026-12-09 because a p95 per route could not be computed from anything
the project stores. `turn_costs` measures a whole chat turn, which the model
dominates, and the runtime logs are not counted.

## What is measured

Each instrumented route writes one row to the `route_timings` collection:

| Field | Meaning |
| --- | --- |
| `route` | the path, for example `/api/chat` |
| `ms` | milliseconds from handler entry to the response being returned |
| `status` | the HTTP status the route answered with |
| `at` | ISO timestamp, UTC |

Nothing else. No user id, no email, no ip, no request body, no turn id. A test
fails if an identifier-shaped field appears in that row.

## The rules

- **A timing row can never fail a request.** The write is handed to
  `after()` from `next/server`, so it runs once the response is on its way, and
  every path is wrapped: a failed write is a log line
  (`route_timing_write_failed`), never an error a caller sees.
- **A percentile below twenty samples is not printed.** The rollup says
  `too few samples to say anything (n of 20)` instead. A number invented from
  three requests is worse than no number.
- **The number is time to response, not time to the last token.** For a
  streaming route that is time to first byte, which is the part a person waits
  through before text appears. The full turn length lives in `turn_costs`.

## Instrumented today

- `/api/chat` and `/api/chat/stream`
- every route under `/api/cron/*`, through `timedRoute(...)`

## The window, and why a daily job needed one

A route that runs once a night writes one row a day, so a rule of "twenty samples
in one day" could never be satisfied by any cron route: the honest answer would
have stayed "too few samples" forever. The rollup therefore takes
`?days=N` (1 to 90, default 1) and reads the given UTC day plus the `N - 1` days
before it, returning `since` and `until` so the span is never implicit.

The twenty-sample floor does not move. What changes is that a nightly route can
reach it: twenty runs is twenty days. Until then it keeps saying so.

## The rollup

`GET /api/cron/route-timings?day=YYYY-MM-DD`, behind `CRON_SECRET`. It reports
p50 and p95 per route for the UTC day, names the slowest three, and carries the
sample count for each. It is not in `vercel.json`: the plan caps how many cron
jobs a project may declare, and the loop calls it after a deploy.

## Known gap: the homepage

The marketing page is a server component, not a route handler. Its render time
is not a request time, and the timing wrapper has nothing to wrap. Two honest
ways to get a real number, both of them a decision rather than a chore:

1. **Middleware timing.** Measure the request in `middleware.ts` and attach the
   duration to the response. Honest, but it puts instrumentation on the hot path
   of the page every visitor loads.
2. **The platform metric.** Vercel reports request duration per route. It was
   decided on 2026-12-08 that platform-side numbers are not counted as evidence,
   so using it would mean revisiting that decision.

Until one of those is chosen, the homepage has no p95, and this file is the
record of that rather than a silent absence.

## Turn stage marks (2026-12-09, #644)

The chat route has always recorded per-stage marks (`auth`, `rate_limit`,
`credits`, `context`, `stream_open`, `first_phase`, `first_delta`, `end`) and
written them as one line per request. That line lives in the runtime log, and
`/api/cron/route-timings` refuses to report a route under twenty samples, so a
cold-turn question ("11.69 s to first byte - where did it go?") could only be
answered by arithmetic from outside: 11.69 s cold minus 3.14 s warm, with the
difference attributed to boot and nothing measured inside the request.

The marks are now written onto the turn record the ledger already keeps
(`chat_turns/{requestId}.stages`), sanitised by `sanitizeStages`: stage-shaped
names only, finite non-negative integers, at most 24 marks. `GET
/api/cron/turn-timing?requestId=...` behind `CRON_SECRET` returns those marks
with the turn's status and timestamps, and nothing else - no user id, no
message content, nothing the record did not already hold. The route is not
added to `vercel.json`.

Read `stagesTotalMs` as the last mark, not a sum.

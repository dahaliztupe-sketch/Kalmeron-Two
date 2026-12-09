# Money paths touched on 2026-12-08, and what proves each

One place to read before the next cycles. Every row says what changed, what proves it,
and whether that proof was observed on production or exists only as a test. A money
claim that has neither is not in this file, because there is nothing to check it against.

The rule this file is built on: a proof is production-observed only when a real request
on the deployed commit produced the number quoted, or the audit endpoints reported it.
Anything else, however green, is labelled test-only. Runtime log lines are not used as
proof: the cost ledger is the source of truth and we do not keep logs long enough to
audit against.

## The paths

### 1. Stale-turn sweeper - #606 (`a4ff9ec`)

A stop that lands before 200 delivered characters refunds; at or above it, the charge
stays. The sweeper closes a turn that sat open past 15 minutes.

- Production-observed: `POST /api/cron/sweep-chat-turns` returned
  `{scanned, swept, refunded, kept, failed, timeoutMinutes: 15}` on real abandoned turns,
  and the day audit went `openTurns 1 -> 0, staleOpenTurns 1 -> 0` after a sweep.
- Test-only: the 200-character boundary itself and the branch choice for each side of it
  (`test/turn-sweeper.test.ts`).

### 2. Ledger settlement and reconcile - #607 (`0811bfd`)

A turn settled from outside the invocation that opened it (the stop button) also settles
its `turn_costs` row, and a reconcile pass closes rows the sweep left open.

- Production-observed: `reconciled: {checked: 14, reconciled: 1}` on a real day, with the
  audit moving that turn out of `open` into its true outcome.
- Test-only: that a mirror never invents a `turn_costs` document.

### 3. Streamed-turn registration - #608 (`0b57028`)

`/api/chat/stream` registers its turn, so a stop can find it and the sweeper can see it.

- Production-observed: a streamed turn now has a `chat_turns` record; a stop on it returns
  a verdict instead of `not_found`.
- Test-only: the registration points and the settle-at-the-same-places behaviour
  (`test/stream-turn-registry.test.ts`).

### 4. Body `requestId` and the orphan-ledger rule - #609 (`152453d`)

The turn id travels in the body as well as the header, because production drops the
header; a ledger row with no turn record is closed by the sweeper as `kept` with its own
log line.

- Production-observed: `{"refunded": true, "verdict": "refund"}` with the id only in the
  body; `orphans: {scanned: 1, closed: 1, failed: 0}`; audit `openTurns 1 -> 0`.
- Test-only: the ledger-only close path.

### 5. One turn id for both documents - #611 (`2d81f1c`)

`chat_turns` and `turn_costs` are written under the same id, so neither is an orphan of
the other.

- Production-observed: the stop found the record and refunded when the header was dropped.
- Test-only: that the two writes share the id (`test/turn-id-consistency.test.ts`).

### 6. No phantom charge - #612 (`3fa6fcb`)

A turn with no charge on record no longer claims one: `openTurn`'s default is all zeros,
and the same one-monthly fallback is gone from the abort route and the sweeper.

- Production-observed: a guest-shaped turn streams, settles `kept`, and leaves no open row
  and no refund.
- Test-only, and this one cannot be observed from outside: a guest has no wallet to move
  and `/api/chat/abort` requires a token, so the old phantom-refund path cannot be walked
  with a real balance behind it. The zeros default rests on the diff and its unit test.

### 7. Ledger consistency check - #613 (`8bc848c`)

`GET /api/cron/ledger-consistency?day=` answers whether a day can be trusted: parts sum to
the whole, one outcome per turn, no turn open past the sweeper timeout.

- Production-observed: 2026-12-08, 2026-12-07 and 2026-12-06 all `trustworthy: true` with
  their numbers; 401 with no or a wrong secret; 400 on a day that does not exist.
- Test-only: each failing branch, one test per condition.

### 8. The refund log line says what was asked - #614 (`b66e32e`)

The abort route logged `amount: 1` on every stop; it now logs the recorded breakdown, and a
stop with nothing to ask of the wallet writes `credits_refund_skipped` with its cause.

- Production-observed: the stop refunded exactly one credit (day audit `refunded 6 -> 7`)
  and the day stayed trustworthy.
- Test-only: the log content itself, since we do not treat runtime logs as evidence.

### 9. A refund reports what moved - #615 (`5768172`)

`refundCredits` returns what it actually moved, all five callers log that through one
helper, and a missing wallet is its own anomaly written onto the turn's ledger row, with a
fourth consistency condition.

- Production-observed: the stop refunded one credit (`refunded 7 -> 8`); the day audit ran
  all four conditions and passed, including "no turn recorded a refund against a missing
  wallet".
- Test-only: the `wallet_missing` branch has never fired in production, and cannot be made
  to fire without deleting a real user's wallet document.

### 10. The refund row records what landed - #616 (`a4d72df`)

The `credit_transactions` row recorded the amount requested rather than what the plan caps
let through. It now records the moved deltas, keeps the request beside them, and a turn
record with no `charged` field reads as `charge_unknown` instead of "nothing charged",
with its own log line and a fifth consistency condition.

- Production-observed: the stop still refunds exactly one credit and the day audit passes
  all five conditions.
- Test-only: the clamped row (`amount: 0, requestedAmount: 1`), the missing-wallet row, and
  the `charge_unknown` branch. No turn in production today lacks a `charged` field.

### 11. The stop's answer says what moved - #630

`POST /api/chat/abort` answered `{ refunded, verdict }`, and `refunded: true` came back
for every case where the claim allowed a refund - including the two where the wallet did
not move: a turn that recorded no charge, and a plan that does not count credits. A client
reading that body could not tell "one credit came back" from "nothing stood to be
refunded", the same false claim the log line made before `refundLogFields`.

The body now carries `refundVerdict` (`refunded_credit`, `nothing_to_refund`,
`unlimited_plan`, `wallet_missing`, `no_refund`, `charge_unknown`, `error`), `moved`
(`daily`, `monthly`, `rollover`, `total`) taken from the wallet's own return value, and one
sentence. `refunded` keeps its old meaning and its old values, so anything already reading
it changes nothing.

- Production-observed (2026-12-09, QA account, deployed as `e673914`): a stop 1.3s into a
  fresh turn answered `refundVerdict: "charge_unknown"` with `moved.total: 0`, and the
  wallet was still charged at that moment (`monthlyBalance` 79 -> 78). A second stop on
  the same turn answered `refundVerdict: "refunded_credit"`,
  `moved: { daily: 0, monthly: 1, rollover: 0, total: 1 }`, note "refunded 1 credit", and
  the wallet went back (78 -> 79). That is the point of the change: the first press no
  longer claims a refund it did not make, and the one that moved money says so with its
  amount. The `charge_unknown` answer on a fresh turn is the known charge-recording race
  (the record exists before its charge is noted), and the sweeper remains its backstop.
- Test-only: the `nothing_to_refund`, `unlimited_plan`, `wallet_missing`, `no_refund` and
  `error` bodies, plus a contract test that refuses a non-zero `moved` on any verdict
  other than `refunded_credit`.

### 12. The `noteTurnCharge` fold - written down, not taken (2026-12-09)

`openTurn` writes the turn document with `chargePending`, the charge commits the wallet,
and a second call (`noteTurnCharge`) then writes `charged` onto that document. The two
writes cannot be atomic today, so there is a window where the document exists and says
nothing about the charge. A stop that lands inside it answers `charge_unknown`, and the
sweeper is what eventually settles it.

The fold would write `charged` inside the wallet transaction, on the turn document, in the
same commit. It saves one round trip on every charged turn and closes that window: a stop
would never read a record that is charged but does not say so.

The trade-off, which is why it is not taken:

- When the turn document first carries `charged` moves from "shortly after the charge" to
  "at the instant of the charge". The abort path decides a refund by reading `charged`,
  so the moment that decision becomes possible moves with it, and the `charge_unknown`
  branch stops being the normal path for a fresh turn.
- The wallet transaction would then write to a second collection. Every money test that
  pins the wallet's shape (`test/wallet-delta`, `wallet-credits`, `wallet-only-gate`,
  `reconcile-wallet`) reads a transaction that touches the wallet only, and the sweeper's
  assumptions about which document settles first would need re-deriving.
- A failed turn-document write would then roll back a charge that today stands on its own,
  which is the opposite of the current rule that a charge is never undone by a later write.

The owner's answer on 2026-12-09 was no for now: the round trip stays, the window stays,
and the sweeper keeps being the backstop. Reopening it is his call, not a loop decision.

## What is still not observed anywhere

- The `wallet_missing` and `charge_unknown` anomalies: test-only. Both need a data state
  that does not exist in production and that I will not create on a real user's document.
- What a wallet actually holds after a refund. No admin surface reads another user's
  balance, so every "moved" claim rests on the transaction committing, not on reading the
  balance afterwards. The day audit is the closest thing to a second opinion, and it reads
  the ledger, not the wallet.
- `lifetimeConsumed` used to decrease by the requested amount even when the plan caps
  clamped the refund, which left the counter lower than the wallet. The owner asked for it
  to move by the delta the wallet actually gained; it now does, and the requested amount
  stays in the transaction row as `requestedAmount`. The proof is a unit test with a
  clamped wallet and a normal one, not a production read: no surface shows another user's
  `lifetimeConsumed`.

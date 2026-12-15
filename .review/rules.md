# Review rules — Kalmeron-Two

Written from incidents that actually shipped here. A finding that matches one of
these is worth a comment; anything else is noise.

## 1. A charge must leave a record (MISSING_LEDGER_ENTRY)
Money paths: app/api/council/stream, app/api/chat*, credit deduction, turn_costs, usage_daily.
A credit was deducted per agent and written nowhere. A client disconnect or a platform
timeout left the credits gone with nothing for the sweeper to find.
Bad shape: deduct, then call the model, then write the record. If the request dies in
between, the user is charged for nothing.
Ask: if this path throws or the client disconnects right after the deduction, is there a
row somewhere that says the charge happened?

## 2. A failed read must not become a default (SILENT_FALLBACK)
A plan lookup whose catch returned "free" turned every wallet without a plan field into
unlimited free questions; balances were refilled to 100 before every question.
Bad shape: a catch that returns a free plan, or a nullish default on a billing read.
Ask: when this read fails, does the code give the user more access or a lower price?

## 3. Refunds are writes, not fire-and-forget (MONEY_PATH_BUG)
A refund sent without awaiting its write was lost. The stop-button refund path and the
session worker both had this.
Ask: is the refund awaited, and is it recorded even when the response is already gone?

## 4. Anything the network can retry must be idempotent (NO_IDEMPOTENCY)
Checkout sessions, payment webhooks, sweeper jobs, cron routes.
Ask: if this runs twice with the same id, does the second run change money or state again?

## 5. Sessions and sweeps race (RACE_CONDITION)
Two workers closing the same session, a cancel arriving during a charge, a sweeper running
while a stream is still open.
Ask: can two of these run at once, and does the code assume it cannot?

## 6. Authorization is checked on the entity, not the route (AUTH_BYPASS)
The users rule was open for months; admin "delete user" left the user's chats behind; cron
routes must reject a missing or wrong key.
Ask: does this handler prove the caller owns this exact document, or only that they are
signed in?

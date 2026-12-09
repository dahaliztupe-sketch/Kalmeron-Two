# Dashboard audit: is the API surface complete, and what happens when it fails

Audited 2026-12-09 against `05384b4`. Method and numbers, so the next pass can
repeat it rather than trust it.

## Question 1: does every dashboard page have a route behind it?

- 65 `.tsx` files under `app/(dashboard)`, of which 51 are `page.tsx`.
- 83 distinct `/api/*` paths referenced from those pages.
- 161 route files under `app/api`.

Result: **zero missing routes.** The three apparent misses were template
strings with query interpolation (`${qs}`) that the scan read as literal paths,
not absent handlers.

## Question 2: what does a page do when its fetch fails?

`rg -c 'catch \{'` over the dashboard pages finds **59** empty or silent catch
blocks. That is the real gap, not missing endpoints. A silent catch plus an
empty-state render turns "the request failed" into "you have nothing", which is
a claim about the user's account that the page did not verify.

Fixed in this pass: `app/(dashboard)/settings/referrals/page.tsx` read
`GET /api/referrals` as `if (res.ok) setStats(...)` with an empty `catch`, so a
failed load rendered the page with no code and no explanation. It now keeps a
`loadError` state and shows one line above the cards: the read failed, this is
not zero and not "no code yet", reload.

Known good already: `investor/page.tsx` and `investor/health/page.tsx` render
honest error text.

## What is left

The remaining 58 silent catches are not all wrong: some wrap optional
enhancements where the page is correct without the data. The ones worth
changing are reads whose failure currently renders as a fact about the account
(stats, credits, usage, referral state). Triage before touching them; do not
convert a decorative catch into an error banner.

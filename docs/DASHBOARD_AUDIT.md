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

Fixed next: `app/(dashboard)/library/page.tsx` threw on a non-ok read of
`/api/rag/documents` and then caught it into `setDocuments([])`, so a failed
load rendered "لا مستندات بعد" - the page told the user their documents were
gone. It now keeps a `docsError` state and shows the failure in place of the
empty-state line.

Also fixed: `app/(dashboard)/settings/usage/page.tsx` had an honest outer
`catch`, but each of its three reads (`/api/usage/daily`,
`/api/usage/transactions`, `/api/user/credits`) was wrapped in `if (res.ok)` with
no else. A failed wallet read fell through to `creditView(null)` and rendered
"0 من 0 رسالة" - the balance card told the user they had no messages left - and
a failed daily or transactions read rendered "لا توجد بيانات" as a month with no
usage. Each read now records its own failure and the section says the read
failed instead of rendering the empty or zero state.

Also fixed: `app/(dashboard)/notifications/page.tsx` showed a toast when
`/api/account/notifications` failed and nothing else, so the page went on
rendering "لا توجد إشعارات" for as long as it stayed open. A toast that fades is
not a correction. It now keeps a `loadError` state and shows the failure with a
retry in place of the empty state.

Checked and already honest, so do not "fix" them again: `departments/page.tsx`
keeps a `failed` state for `/api/org-chart`; `investor/page.tsx` and
`investor/health/page.tsx` render honest error text.

## What is left

The remaining 58 silent catches are not all wrong: some wrap optional
enhancements where the page is correct without the data. The ones worth
changing are reads whose failure currently renders as a fact about the account
(stats, credits, usage, referral state). Triage before touching them; do not
convert a decorative catch into an error banner.

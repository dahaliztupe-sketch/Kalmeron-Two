# Frozen features (outside the validate-your-idea path)

`next.config.ts` has a block marked **"Frozen (2026-12): outside the single validate-your-idea path. Code kept; remove the line to restore."** Every route in it redirects to another page, so the feature is unreachable even though its code is still in the repo.

This file is the inventory, so nobody has to rediscover it. The UI no longer links to these routes (see `src/lib/seo/redirected-paths.ts` and the filters that use `isRedirectedPath`), which means restoring a feature is a two-step job: delete its redirect line, and its links come back on their own.

## How to restore one

1. Delete the single `{ source: '/<route>', destination: ..., permanent: false }` line from the frozen block in `next.config.ts`.
2. Remove the route from `REDIRECTED_PATHS` in `src/lib/seo/redirected-paths.ts` (the sitemap test checks the two lists agree).
3. Nothing else. Nav items, dashboard tiles and quick-link strips read `isRedirectedPath`, so they reappear automatically.

Restoring does not add new code and does not change pricing or the validate path. It does re-expose a feature that was never reviewed for output quality, so anything restored should be read through once before it faces a user.

## Inventory

This table was wrong until 2026-12-03: it claimed page code was kept for 23 routes, but a later dead-page sweep deleted 21 of those directories. Only two routes still had code. This list is checked against the tree, not against the document.

### Still frozen (code in the repo, redirect active)

None. Every route that still had code has been restored.

### Restored

| Route | Restored | What was checked first |
|---|---|---|
| `/mistake-shield` | 2026-12-03 | Static content page: no API calls, no user data, no pricing, and its own metadata already said it is an unreviewed automated tool. |
| `/legal-templates` | 2026-12-03 | Public page, NDA generated locally in the browser, no API. Before restoring: the badge claiming alignment with Egyptian law 151 and the "contracts to lawyers' standards" line were replaced with template-plus-lawyer-review wording, and the metadata no longer claims the templates are updated to Egyptian law. Its disclaimers stay in both the page and the generated text. |

### Gone

Still redirected, but the page code no longer exists. Restoring one means writing it again, not deleting a line. `git log --diff-filter=D` finds the old files.

`/investor`, `/weekly-report`, `/cap-table`, `/contract-review`, `/whatsapp-agent`, `/brand-voice`, `/arabic-templates`, `/hr-ai`, `/term-sheet-analyzer`, `/legal-ai`, `/customer-discovery`, `/growth-lab`, `/email-ai`, `/smart-pricing`, `/workflows-runner`, `/competitor-watch`, `/benchmarking`, `/market-intelligence`, `/sales-coach`, `/cofounder-health`, `/pitch-practice`

## What is not in this list

Routes whose pages were deleted outright (45 of them) are gone from the repo; `git log` has them if one ever needs to come back. The frozen block only covers pages that were kept on purpose.

## Related

- `next.config.ts`: the redirects themselves.
- `src/lib/seo/redirected-paths.ts`: the same paths as data, used by the sitemap test and by the UI filters.
- `docs/decisions/`: where a decision to restore or delete a frozen feature should be recorded.

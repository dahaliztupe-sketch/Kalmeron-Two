# Frozen features (outside the validate-your-idea path)

`next.config.ts` has a block marked **"Frozen (2026-12): outside the single validate-your-idea path. Code kept; remove the line to restore."** Every route in it redirects to another page, so the feature is unreachable even though its code is still in the repo.

This file is the inventory, so nobody has to rediscover it. The UI no longer links to these routes (see `src/lib/seo/redirected-paths.ts` and the filters that use `isRedirectedPath`), which means restoring a feature is a two-step job: delete its redirect line, and its links come back on their own.

## How to restore one

1. Delete the single `{ source: '/<route>', destination: ..., permanent: false }` line from the frozen block in `next.config.ts`.
2. Remove the route from `REDIRECTED_PATHS` in `src/lib/seo/redirected-paths.ts` (the sitemap test checks the two lists agree).
3. Nothing else. Nav items, dashboard tiles and quick-link strips read `isRedirectedPath`, so they reappear automatically.

Restoring does not add new code and does not change pricing or the validate path. It does re-expose a feature that was never reviewed for output quality, so anything restored should be read through once before it faces a user.

## Inventory

Line counts are the page directory's TypeScript files at the time of writing; they show roughly what is being kept alive, not how finished it is.

| Route | Page code kept | Label used in the app |
|---|---|---|
| `/investor` | 4 files, 1,153 lines | عرض للمستثمرين |
| `/weekly-report` | 2 files, 606 lines | التقرير الأسبوعي |
| `/cap-table` | 1 file, 532 lines | إدارة الحصص |
| `/contract-review` | 1 file, 513 lines | مراجع العقود |
| `/whatsapp-agent` | 1 file, 445 lines | وكيل ذكي 24/7 |
| `/brand-voice` | 1 file, 393 lines | صوت العلامة التجارية |
| `/arabic-templates` | 1 file, 350 lines | (metadata: عقد العمل) |
| `/mistake-shield` | 3 files, 320 lines | درع الأخطاء |
| `/hr-ai` | 1 file, 313 lines | مساعد HR |
| `/term-sheet-analyzer` | 1 file, 309 lines | تحليل Term Sheet |
| `/legal-ai` | 1 file, 307 lines | المساعد القانوني |
| `/legal-templates` | 2 files, 286 lines | النماذج القانونية |
| `/customer-discovery` | 1 file, 275 lines | اكتشاف العملاء |
| `/growth-lab` | 1 file, 266 lines | مختبر النمو |
| `/email-ai` | 1 file, 224 lines | كاتب البريد الذكي |
| `/smart-pricing` | 1 file, 220 lines | التسعير الذكي |
| `/workflows-runner` | 1 file, 219 lines | مسارات جاهزة |
| `/competitor-watch` | 1 file, 216 lines | رصد المنافسين |
| `/benchmarking` | 1 file, 210 lines | (no label; route name only) |
| `/market-intelligence` | 1 file, 204 lines | استخبارات السوق |
| `/sales-coach` | 1 file, 203 lines | مدرّب المبيعات |
| `/cofounder-health` | 1 file, 111 lines | فحص صحة فريق المؤسسين |
| `/pitch-practice` | 1 file, 66 lines | تدريب الـ Pitch |

23 routes, roughly 7,700 lines of page code.

## What is not in this list

Routes whose pages were deleted outright (45 of them) are gone from the repo; `git log` has them if one ever needs to come back. The frozen block only covers pages that were kept on purpose.

## Related

- `next.config.ts`: the redirects themselves.
- `src/lib/seo/redirected-paths.ts`: the same paths as data, used by the sitemap test and by the UI filters.
- `docs/decisions/`: where a decision to restore or delete a frozen feature should be recorded.

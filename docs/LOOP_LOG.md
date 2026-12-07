# Loop log

One line per merged pull request: what changed, what actually proved it, and the
one command that undoes it. The git log has the diffs; this has the parts a diff
cannot show, which is how a change was verified and what it did not prove.

Written at merge time. A line is never edited afterwards: if a later change
supersedes one, it gets its own line and says so.

| When (EET) | PR | Commit | What changed | What proved it | Undo |
| --- | --- | --- | --- | --- | --- |
| 2026-12-07 02:05 | #486 | `88a4529c` | `/egypt-calc` says the calculator cannot run on this deployment instead of offering a dead one | unit tests only. The production state it describes (worker not deployed) cannot be reproduced locally | `git revert 88a4529c` |
| 2026-12-07 02:10 | #487 | `84d70f78` | the build fails when a component asks for an i18n key nobody wrote | the guard's own test, and a green build | `git revert 84d70f78` |
| 2026-12-07 02:15 | #488 | `a91040b2` | guest chat gets the same fail-closed daily cap as the other guest surfaces | unit tests | `git revert a91040b2` |
| 2026-12-07 02:22 | #489 | `af984968` | a counter-store failure costs the request instead of exempting it | unit tests, three files | `git revert af984968` |
| 2026-12-07 02:30 | #490 | `a9b3f9d3` | the daily credit limit the pricing page promises is enforced | unit tests. The limit reads the published plan constants rather than a second copy | `git revert a9b3f9d3` |
| 2026-12-07 02:34 | #491 | `35b86479` | the OSV scanner runs as an action, because the reusable workflow it pointed at never started | the job itself. It is red, and stays red: it reports real vulnerabilities, that is the job working | `git revert 35b86479` |
| 2026-12-07 02:38 | #492 | `9eef0692` | the admin cost dashboard reads `turn_costs` instead of one instance's memory | unit test on the rollup | `git revert 9eef0692` |
| 2026-12-07 02:42 | #493 | `9046a889` | `turn_cost` rows age out after 365 days, and every run records what it did in `retention_runs` | unit tests, plus the cron-schedule test | `git revert 9046a889` |
| 2026-12-07 02:45 | #494 | `be2004cb` | transitive Python pins for the scanner findings that can be pinned | the scanner output. There is no Python runtime test in CI, so the pins are not exercised | `git revert be2004cb` |
| 2026-12-07 02:50 | #495 | `5d87ddaf` | Fawry: no staging default, constant-time signature comparison, tests for the signature builder, the webhook and the amount check | unit tests. No call was made to the Fawry sandbox, so the integration itself is still unproven | `git revert 5d87ddaf` |
| 2026-12-07 02:56 | #496 | `88b6b415` | the daily health probe records which worker is missing and for how many days, on the existing probe-summary document | unit tests. The log line itself only exists in production logs, and the repo has no alert routing to carry it | `git revert 88b6b415` |
| 2026-12-07 03:00 | #497 | `4b5300ca` | CI opens every public page and fails if one does not answer with a full HTML document or renders an error boundary | the e2e job. The first version was red on 24 healthy pages because it searched the raw response for error strings | `git revert 4b5300ca` |
| 2026-12-07 03:05 | #498 | `28f7b554` | a loop log, one line per merged PR, with the twelve PRs of that night backfilled | the file itself and a green build | `git revert 28f7b554` |
| 2026-12-07 03:12 | #499 | `e4443589` | the chat page split: thirteen presentational components, five data tables and five types moved out of `app/(dashboard)/chat/page.tsx`, which went from 2,285 to 1,246 lines | typecheck, lint, unit tests and the e2e job. Nothing opens the chat page signed in, so the rendering itself is unproven. Two imports were missing on the first two runs and CI, not I, found both | `git revert e4443589` |
| 2026-12-07 03:15 | #501 | `38240388` | one `requireUserId` instead of four private copies of a token-only auth helper, in `/api/plan`, `/api/cap-table/save` and the two WhatsApp routes | typecheck, lint, unit tests and the e2e job. The existing route tests cover the 401 paths, so the behaviour is asserted, not just compiled | `git revert 38240388` |
| 2026-12-07 03:16 | #500 | `259d8fb7` | the DPIA stops contradicting itself about retention, and the loop log gains its #498 and #499 lines | build and lint; the claim was checked against the purge job's own code | `git revert 259d8fb7` |
| 2026-12-07 03:19 | #502 | `170c65f9` | a second guest key in front of the shared daily ceiling: 10 plans / 4 roles / 20 chats per identity per day, global ceiling untouched | ten new unit tests, plus thirteen older suites repaired because they mocked the module without the new export. Not exercised against a real Firestore, and this box cannot run the suite locally, so CI is the only proof | `git revert 170c65f9` |
| 2026-12-07 03:22 | #503 | `7157fd0d` | loop-log lines for #500, #501 and #502 | build and lint; the lines were checked against the merges they describe | `git revert 7157fd0d` |
| 2026-12-07 03:50 | #504 | `7ecb9c91` | NEEDS_HUMAN records that the guest identity salt is still the default in the repo, and the three optional per-identity cap variables | build and lint; the claim is about an environment variable that is not set, which I checked by reading the code path, not the Vercel project | `git revert 7ecb9c91` |
| 2026-12-07 09:11 | #506 | `d1b2598e` | dependabot: eslint-config-next 16.4.6 to 16.5.0 | the PR's own CI: lint, typecheck, unit tests, build and e2e | `git revert d1b2598e` |
| 2026-12-07 09:11 | #507 | `65558025` | dependabot: fifteen production minor and patch updates in one group | the PR's own CI. The honest gap: neither dependabot branch tested the lockfile the two merges produce together, so the push run on `main` after both is the check that matters | `git revert 65558025` |
| 2026-12-07 09:13 | #508 | `2b5c2f89` | a failing test run now names its failing tests, read from the junit file vitest writes before its reporter crashes | the extraction was run against a sample junit file with one failure and one error. The step itself only runs on a red job, so CI proves it the first time something fails | `git revert 2b5c2f89` |
| 2026-12-07 09:19 | #413 | `928ad75a` | dependabot: actions/setup-node 6 to 7, across every workflow | the PR's own CI, and then every workflow on main's push run, which is the first time the new action version actually executed | `git revert 928ad75a` |
| 2026-12-07 09:40 | #512 | `6586a2cd` | a turn whose only answer is an error message is refunded instead of charged: the direct path classifies its outcome like the council path and throws on failure, so the route's existing refund runs. The original provider error is rethrown unwrapped, so a quota refusal still classifies | unit tests on the classification plus source assertions that the direct path throws and the route refunds, and the full CI on the PR. No test drives a real provider refusal through the graph, and production still runs the old build | `git revert 6586a2cd` |
| 2026-12-07 10:02 | #514 | `5e42e492` | one credit is one message: the ladder is free 100 / starter 246 / pro 493 / founder 1,235 a month, prices untouched, the per-message charge drops from 5 credits to 1, and every daily promise leaves the copy. A new test reads the config, the enforced budget and the copy and fails on any disagreement | the PR's own CI, including the new plan-numbers suite. The signed-in usage, billing and indicator screens are compiled and linted but not rendered by CI, and the daily bucket is neutered by equality rather than deleted | `git revert 5e42e492` |
| 2026-12-07 10:47 | #517 | `81149606` | Pillow 13.0.0 pinned in embeddings-worker, where it resolved to 10.4.0 through fastembed with thirteen advisories | the OSV table on the PR: the pillow rows are gone and the total fell from 96 to 34. Build, typecheck, lint and the pdf-worker pytest job green. Nothing runs the embeddings worker | `git revert 81149606` |
| 2026-12-07 10:51 | #518 | `ea83122b` | h11 0.16.0 pinned in egypt-calc and embeddings-worker against PYSEC-2026-348 (9.1). The pin is inside httpcore 1.0.9's `h11>=0.16` and uvicorn 0.32.1's `h11>=0.8` | the OSV table again: the h11 rows are gone and the total fell to 33. The first rebase dropped #517's Pillow pin; a diff against main caught it before merge | `git revert ea83122b` |

## Adding a line

- One line per pull request, appended at merge, in the order merged.
- "What proved it" is what ran, not what the change is meant to do. If only a
  unit test ran, say unit test; if nothing ran, say nothing ran.
- Undo is a command that can be pasted, and it is the commit that is on `main`.
- A pull request that only adds lines to this file does not get a line of its own, or the log would only ever grow itself.

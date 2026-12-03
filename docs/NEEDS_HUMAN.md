# What needs a human

Things the code cannot settle: accounts, settings, money, legal exposure, or a judgement call about what the product is. Each item says what is blocked, what I checked, and what the smallest decision looks like.

Last reviewed: 2026-12-03.

## 1. Deploy

The live site (`kalmeron-two.vercel.app`) is behind `main`. Visitors still see the old title, "سبعة أقسام تشغيلية" and "57 مساعداً ذكياً", and `/pricing` still shows "ابدأ مجاناً" and "بدون بطاقة". Everything merged since is honest copy, a smaller reachable nav, and no dead links.

Deploying is the owner's word ("ننشر"). Nothing in the repo needs to change first.

## 2. Billing code

`src/lib/billing/plans.ts` and the Fawry/Stripe checkout routes carry real prices, while `/pricing` says the product is experimental, no payment is taken, and prices are not set. Both cannot be true for a visitor who finds the checkout.

Options: add a "billing not enabled" guard to the checkout routes, or keep them dormant until merchant keys and prices are real. Three unused billing components (`components/billing/*`) are held in the repo pending this.

## 3. Age requirement — resolved for the account holder, one residual rule

Google's Gemini API terms say: "You must be 18 years of age or older to use the APIs." The account holder meets that requirement, so the account itself is fine.

The same paragraph adds a second rule: the service must not be "directed towards or is likely to be accessed by individuals under the age of 18". Kalmeron is a founder tool, not a product aimed at minors, but marketing copy and any school or student outreach should stay clear of that line. Reviewed 2026-12-03 against https://ai.google.dev/gemini-api/terms.

## 4. Code scanning configuration

GitHub reports a failing check named "CodeQL: 1 configuration not found" on pull requests. The CodeQL analysis workflow itself passes. Fixing it needs repository settings access (Settings → Code security); the automation token has Contents and Pull request write only, no security scope.

## 5. Signup funnel stage

`app/api/auth/mark-signup/route.ts` documents a client call that does not exist, so the funnel's first stage is always empty. Either wire it from the signup flow or drop the stage. No data is being lost today; the number is just always zero.

## 6. Output quality review

Nothing in the repo has been read end to end by a person for quality. The audit asked for a review of ten real outputs; that is a human judgement, not a test. Until it happens, every claim about output quality stays out of the marketing copy.

## 7. Name, logo, domain

The product name lives in `src/lib/brand.ts` and the locale files. `scripts/rename-brand.mjs` exists for a rename. A new name, logo file and domain are all owner decisions; nothing is blocked until then, but the rename gets more expensive the longer copy accumulates.

## 8. Which frozen features to restore

`docs/FROZEN_FEATURES.md` lists 23 routes whose code is kept but whose redirects make them unreachable. Restoring one is a two-line change. Which of them belong in the product is a product decision; the code cannot answer it.

## 9. Payment and tax questions

Egypt Calc covers income tax, VAT and social insurance rates, and the legal corpus covers Egyptian law. Whether the numbers and citations are current is a question for an accountant or lawyer. The app says so in its own disclaimers, and that is as far as code can go.

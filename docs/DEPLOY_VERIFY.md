# Deploy verification: one credit is one message (#514, `5e42e492`)

Read this after the deploy, before anyone says it is done. One pass, two widths,
each line either matches or the deploy goes back.

Rollback target is the deployment that was live before: `dpl_A5Difm1i12TJT19w897UYrBKWCoF`
(`/api/version` reads `0b10d77`). Roll back first, ask questions after.

## What a person can see

Prices are unchanged: 0 / 199 / 399 / 999 EGP. Messages per month are free 100,
starter 246, pro 493, founder 1,235. One credit is one message, so the header
counter, the usage page and the plan copy must all read the same number. No
surface may mention a daily allowance, because there is none.

## The four surfaces, at 1440 and at 390

Signed in as the owner on production.

1. **Usage page** (`/settings/usage`)
   - Two cards only: `الرصيد الشهري المتبقي` (with `من N رسالة`) and `مستخدَم هذا الشهر`.
     No `الرصيد اليومي المتبقي` and no `مستخدَم اليوم`.
   - One progress bar: `الحد الشهري`. No `الحد اليومي`.
   - Renewal section has two boxes: `الباقة الحالية` and `تجديد الرصيد الشهري`.
     No `تجديد الرصيد اليومي`.
   - No horizontal overflow at 390.
2. **Billing tab** (plan and wallet card)
   - Two balance cards: `الرصيد الشهري` and `رصيد مرحّل`. No `الرصيد اليومي`.
   - `إجمالي الرصيد المتاح` equals the monthly balance plus the rolled-over one,
     not the old sum that also added the daily bucket.
3. **Credits indicator** (header, signed in)
   - The number is the monthly remaining, and the tooltip reads
     `الرصيد الشهري: used / limit رسالة`.
   - It turns amber only when the month is under 10% left.
4. **Upgrade banner** (free plan, monthly use above 80%)
   - Copy reads `استخدمت N% من رصيدك الشهري`. No `اليومي`.

## The pricing page, signed out

- Free card: `100 رسالة شهرياً`, no `يومياً` anywhere on the page.
- Starter 246, Pro 493, Founder 1,235, each as `N رسالة شهرياً`.
- Prices 0 / 199 / 399 / 999 EGP, unchanged.
- The comparison row says `100 رسالة شهرياً`, not `200 رسالة`.

## The five surfaces from the before shots

Same five, same widths, each compared against its own before shot rather than
against memory. A surface that moved without a reason in the change log goes
back with the rest.

The five, in the order they were shot, with what each proved at the time:

1. `/dashboard` at 1440 — the `$0.00` tile labelled `استهلاك اليوم`, and a banner
   claiming 100% of today's credit while the header read 2,900. Both must still
   tell the same story after the unit change.
2. `/settings/usage` at 1440 — `الرصيد اليومي المتبقي 0 من 200`, a daily bar at
   200/200, a monthly bar reading `3,000 / 100`, and a chart labelled ج.م. This
   is the surface the pricing change rewrites most; the daily bar and the daily
   card must be gone and the monthly numbers must be the ladder.
3. `/egypt-calc` — raw keys rendered on the page instead of Arabic labels.
4. `/dashboard` at 390 — the bottom navigation labels barely legible.
5. The full-screen profile error that replaced the whole shell.

## The one check a browser cannot do

On the free plan, send one message and watch the counter. It must drop by exactly
one, and the `turn_costs` document for that turn must show `lines` at least 1.
If the counter drops by five, the deploy is serving the old charge and the whole
ladder is a promise the code does not keep.

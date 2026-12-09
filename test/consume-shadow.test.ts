import { describe, it, expect } from 'vitest';
import { splitCharge } from '@/src/lib/billing/wallet-rules';

/**
 * فحص ظلّي لتبديل توزيع الخصم (2026-12-09): توزيع `consumeCredits` القديم مكتوب
 * هنا كما كان، ويُقارن بـ`splitCharge` على شبكة أرصدة. الغرض إثبات التكافؤ حيث
 * يجب أن يكون، وتوثيق الفرق الوحيد عمداً في مكان واحد.
 */
function legacySplit(monthlyBalance: number, rolledOverCredits: number, amount: number) {
  let remaining = amount;
  let monthly = 0;
  let rollover = 0;
  if (monthlyBalance >= remaining) {
    monthly = remaining;
    remaining = 0;
  } else {
    monthly = monthlyBalance;
    remaining -= monthlyBalance;
  }
  if (remaining > 0 && rolledOverCredits >= remaining) {
    rollover = remaining;
    remaining = 0;
  } else if (remaining > 0) {
    rollover = rolledOverCredits;
    remaining -= rolledOverCredits;
  }
  return { monthly, rollover, shortfall: remaining };
}

const balances = [0, 1, 2, 3, 5, 40, 99, 100, 246, 493, 1235, 2875, 5000];
const amounts = [0, 0.5, 1, 2, 3, 4, 5, 10, 40, 100, 101, 1000, 5001];

describe('splitCharge — فحص ظلّي مقابل التوزيع القديم', () => {
  it('matches the old split on every non-negative pair of buckets', () => {
    const diffs: any[] = [];
    for (const monthlyBalance of balances) {
      for (const rolledOverCredits of balances) {
        for (const amount of amounts) {
          const before = legacySplit(monthlyBalance, rolledOverCredits, amount);
          const after = splitCharge({ monthlyBalance, rolledOverCredits }, amount);
          if (JSON.stringify(before) !== JSON.stringify(after)) {
            diffs.push({ monthlyBalance, rolledOverCredits, amount, before, after });
          }
        }
      }
    }
    expect(diffs).toEqual([]);
  });

  it('treats a negative bucket as empty, where the old split subtracted it', () => {
    // الفرق الوحيد عمداً. القديم حسب `monthly = -3` ثم زاد الطلب ثلاثة، فخصم
    // ثمانية من الترحيل وكتب الشهري صفراً؛ الجديد يقرأ الدلو السالب فارغاً
    // ويخصم خمسة ويترك -3 كما هي. الحالة لا تُنتجها أي كتابة: الخصم لا يتجاوز
    // الرصيد، والتسوية تقصّ عند صفر. سجّلها NEEDS_HUMAN البند 29 كسؤال للمالك.
    expect(legacySplit(-3, 10, 5)).toEqual({ monthly: -3, rollover: 8, shortfall: 0 });
    expect(splitCharge({ monthlyBalance: -3, rolledOverCredits: 10 }, 5)).toEqual({
      monthly: 0,
      rollover: 5,
      shortfall: 0,
    });
  });

  it('never splits more than the amount, whatever the balances', () => {
    for (const monthlyBalance of balances) {
      for (const rolledOverCredits of balances) {
        for (const amount of amounts) {
          const split = splitCharge({ monthlyBalance, rolledOverCredits }, amount);
          expect(split.monthly + split.rollover).toBeLessThanOrEqual(amount);
        }
      }
    }
  });
});

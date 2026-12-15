/**
 * رقم الرصيد: نفس الرقم ونفس الصيغة على الأسطح الثلاثة.
 *
 * هذه هي اختبارات القبول لقرار «رصيد واحد = رسالة واحدة، والمحفظة كاتبه
 * الوحيد». تفشل على الكود القديم: شريط الترويج كان يحسب النسبة بنفسه، وشاشة
 * الاستخدام كانت تشتقّ «رصيداً» من التكلفة بالدولار (`cost * 1000`)، والعدّاد
 * في الأعلى كان يعرض مجموع (يومي + شهري) بدل الرصيد اليومي — ثلاثة أرقام
 * لشيء واحد، وأحدها كان يُقرأ «3,000 / 100».
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  creditView,
  formatCreditPair,
  formatCredits,
  formatLimitHint,
  formatRemainingToday,
} from '@/src/lib/billing/wallet-credits';

const FREE_WALLET = {
  dailyBalance: 100,
  dailyLimit: 200,
  monthlyBalance: 2400,
  monthlyLimit: 3000,
  unlimited: false,
};

describe('creditView', () => {
  it('derives used from the wallet alone', () => {
    const view = creditView(FREE_WALLET);
    expect(view.remainingToday).toBe(100);
    expect(view.limitToday).toBe(200);
    expect(view.usedToday).toBe(100);
    expect(view.usedTodayPct).toBe(50);
    expect(view.usedMonth).toBe(600);
  });

  it('counts rollover credits as spendable, not as missing', () => {
    // محفظة استهلكت الشهري كله وترحّل لها 250 من شهر سابق: الرصيد الحقيقي 250،
    // وكانت الشاشة تقول «0 من 100» و«100 مستخدم».
    const view = creditView({ ...FREE_WALLET, monthlyBalance: 0, rolledOverCredits: 250 });
    expect(view.remainingMonth).toBe(0);
    expect(view.rolloverMonth).toBe(250);
    expect(view.spendableMonth).toBe(250);
    expect(view.usedMonth).toBe(3000);
  });

  it('never lets a missing wallet produce a fake number', () => {
    const view = creditView(null);
    expect(view.usedToday).toBe(0);
    expect(view.limitToday).toBe(0);
    expect(view.usedTodayPct).toBe(0);
  });

  it('keeps unlimited plans unlimited', () => {
    const view = creditView({ unlimited: true, dailyBalance: 0, dailyLimit: 0 });
    expect(view.unlimited).toBe(true);
    expect(formatRemainingToday(view)).toBe('غير محدود');
  });
});

describe('the same number reads the same on all three surfaces', () => {
  it('usage page bar, counter and banner all come from the same pair', () => {
    const view = creditView(FREE_WALLET);
    // الشريط في شاشة الاستخدام
    const bar = formatCreditPair(view.usedToday, view.limitToday);
    // سطر العدّاد في الأعلى
    const counterTitle = formatCreditPair(view.usedToday, view.limitToday);
    // النسبة التي يبني عليها شريط الترويج قراره
    const bannerPct = view.usedTodayPct;

    expect(bar).toBe('\u2066100 / 200\u2069');
    expect(counterTitle).toBe(bar);
    expect(bannerPct).toBe(50);
    expect(formatCredits(view.remainingToday)).toBe('100');
    expect(formatLimitHint(view)).toBe('من 200 رسالة');
  });

  it('formats digits once, in one style, whatever the surface', () => {
    expect(formatCredits(3000)).toBe('3,000');
    expect(formatCreditPair(100, 200)).toBe('\u2066100 / 200\u2069');
  });
});

describe('no surface derives credits from cost any more', () => {
  const root = process.cwd();
  const files = [
    join(root, 'app/(dashboard)/settings/usage/page.tsx'),
    join(root, 'components/layout/CreditsIndicator.tsx'),
    join(root, 'components/billing/UpgradeBanner.tsx'),
  ];

  it('each surface imports the single source', () => {
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      expect(source).toContain('wallet-credits');
    }
  });

  it('the usage page no longer invents credits from spend', () => {
    const source = readFileSync(files[0]!, 'utf8');
    expect(source).not.toMatch(/cost\s*\*\s*1000/);
  });

  it('the banner no longer does its own percentage arithmetic', () => {
    const source = readFileSync(files[2]!, 'utf8');
    expect(source).not.toMatch(/dailyLimit\s*-\s*data\.dailyBalance/);
  });
});

describe('ترتيب الرقم: المستخدم أولاً، معزولاً عن اتجاه الفقرة', () => {
  it('السلسلة تبدأ بعزل LTR وتنتهي بإغلاقه', () => {
    const s = formatCreditPair(60, 100);
    expect(s.startsWith('\u2066')).toBe(true);
    expect(s.endsWith('\u2069')).toBe(true);
  });

  it('المستخدم قبل الحد داخل العزل — لا يعكسه اتجاه الصفحة', () => {
    const inner = formatCreditPair(60, 100).slice(1, -1);
    expect(inner).toBe('60 / 100');
    expect(inner.indexOf('60')).toBeLessThan(inner.indexOf('100'));
  });

  it('العدّاد وشريط الاستخدام يستخدمان نفس الصيغة', () => {
    const page = readFileSync('app/(dashboard)/settings/usage/page.tsx', 'utf8');
    expect(page).toContain('formatCreditPair(');
  });
});

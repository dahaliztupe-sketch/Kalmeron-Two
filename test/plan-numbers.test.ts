/**
 * رقم واحد في كل سطح: ما يُعرض هو ما يُنفَّذ.
 *
 * الشكوى التي وُلد منها هذا الملف: صفحة الأسعار كانت تعد بـ«3,000 رسالة شهرياً»
 * و«200 يومياً»، والمنفَّذ فعلاً كان سقفاً ثالثاً مشتقاً (600). هذا الاختبار
 * يقرأ الإعداد والمنفَّذ والنسخة، ويفشل عند أي اختلاف، فلا يعود الانحراف
 * ممكناً بصمت.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PLANS, MAIN_PLAN_ORDER, type PlanId } from '@/src/lib/billing/plans';
import { monthlyTurnBudget } from '@/src/lib/llm/turn-budget';

/** السلم المعلن: رصيد واحد = رسالة واحدة. */
const LADDER = { free: 100, starter: 246, pro: 493, founder: 1235 } as const;

describe('السلم والأرقام المنفَّذة', () => {
  it('الرصيد الشهري في الإعداد هو السلم المعلن', () => {
    for (const [planId, messages] of Object.entries(LADDER) as [PlanId, number][]) {
      expect(PLANS[planId].monthlyCredits, planId).toBe(messages);
    }
  });

  it('المنفَّذ (سقف الأدوار) يساوي المعروض، بلا مشتقات', () => {
    for (const [planId, messages] of Object.entries(LADDER) as [PlanId, number][]) {
      expect(monthlyTurnBudget(planId, {}), planId).toBe(messages);
    }
  });

  it('رصيد واحد = رسالة واحدة: خصم الدور الواحد رصيد واحد', () => {
    const route = readFileSync('app/api/chat/route.ts', 'utf8');
    expect(route).toContain("consumeCredits(1, 'Supervisor'");
  });

  it('الأسعار لم تتحرك', () => {
    expect(PLANS.starter.priceMonthlyEgp).toBe(199);
    expect(PLANS.pro.priceMonthlyEgp).toBe(399);
    expect(PLANS.founder.priceMonthlyEgp).toBe(999);
    expect(PLANS.free.priceMonthlyEgp).toBe(0);
  });
});

describe('النسخة تقول نفس الرقم ولا تعد بحد يومي', () => {
  it('لا كلمة «يومي» في ميزات أي خطة', () => {
    for (const plan of Object.values(PLANS)) {
      for (const feature of plan.featuresAr) {
        expect(feature, `${plan.id}: ${feature}`).not.toContain('يومي');
      }
    }
  });

  it('السطر الشهري في النسخة يحمل الرقم المنفَّذ نفسه', () => {
    for (const planId of MAIN_PLAN_ORDER) {
      const plan = PLANS[planId];
      const line = plan.featuresAr.find((f) => f.includes('شهرياً'));
      expect(line, planId).toBeDefined();
      expect(line, planId).toContain(plan.monthlyCredits.toLocaleString('en-US'));
    }
  });

  it('مقارنة صفحة الأسعار تحمل الرقم الجديد لا القديم', () => {
    const comparisons = readFileSync('src/lib/seo/comparisons.ts', 'utf8');
    expect(comparisons).not.toContain('200 رسالة');
    // منذ 2026-12-09 الرقم يُقرأ من الإعداد لا يُكتب بيد: لا نسخة ثابتة تنحرف.
    expect(comparisons).toContain('PLANS.free.monthlyCredits');
    expect(comparisons).not.toContain("'100 رسالة شهرياً'");
  });
});

describe('لا سطح يعرض رصيداً يومياً', () => {
  const surfaces = [
    'components/layout/CreditsIndicator.tsx',
    'components/billing/UpgradeBanner.tsx',
    'components/billing/BillingTab.tsx',
    'app/(dashboard)/settings/usage/page.tsx',
  ];

  it('لا نص يومي ولا حد يومي معروض في أي سطح', () => {
    for (const file of surfaces) {
      const source = readFileSync(file, 'utf8');
      // التعليقات تشرح الإزالة، فلا تُعدّ نصاً معروضاً.
      const rendered = source
        .split('\n')
        .filter((line) => !/^\s*(\/\/|\/\*|\*|\{\/\*)/.test(line))
        .join('\n');
      expect(rendered, file).not.toMatch(/الحد اليومي|رصيدك اليومي|الرصيد اليومي|usedToday|limitToday|remainingToday/);
    }
  });
});

describe('نسخة المقارنات تقول ما ينفّذه الكود', () => {
  const comparisons = readFileSync('src/lib/seo/comparisons.ts', 'utf8');

  it('لا تعد بحد يومي — لا يوجد حد يومي في الكود', () => {
    // سبع جداول مقارنة كانت تقول «حد يومي (لم يُحدد بعد)» بعد إزالة الحد اليومي.
    expect(comparisons).not.toContain('حد يومي');
  });

  it('الخطة المجانية مكتوبة برقم الإعداد لا برقم قديم', () => {
    // منذ 2026-12-09: السطر يُبنى من الإعداد في مكان واحد بدل ثماني نسخ مكتوبة.
    expect(comparisons).toContain('PLANS.free.monthlyCredits.toLocaleString');
    expect(comparisons).not.toMatch(/'\d+ رسالة شهرياً'/);
  });
});

/**
 * الحد اليومي: الرقم المعلن في صفحة الأسعار يجب أن يمنع فعلاً.
 *
 * التدقيق (البند 3) وجد أن `consumeCredits` يكمل من الشهري حين ينفد اليومي،
 * فالحد اليومي لم يكن حداً. هذه الاختبارات تثبت القرار الجديد: الخصم يرفض
 * حين ينفد الدلو اليومي (على مسار الرسائل)، والدلو يتجدّد لنفسه إن تأخّر
 * cron التصفير.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  DAILY_WINDOW_MS,
  dailyCapMessage,
  dailyDecision,
  rollDailyBucket,
} from '@/src/lib/billing/daily-cap';
import { PLANS } from '@/src/lib/billing/plans';

const T0 = 1_800_000_000_000;

describe('rollDailyBucket', () => {
  it('keeps the balance while the window is open', () => {
    const state = rollDailyBucket(
      { dailyBalance: 12, dailyLimit: 200, dailyResetAtMs: T0 + 60_000 },
      T0,
    );
    expect(state.rolled).toBe(false);
    expect(state.dailyBalance).toBe(12);
    expect(state.dailyResetAtMs).toBe(T0 + 60_000);
  });

  it('refills to the limit once the window has passed', () => {
    const state = rollDailyBucket(
      { dailyBalance: 0, dailyLimit: 200, dailyResetAtMs: T0 - 1 },
      T0,
    );
    expect(state.rolled).toBe(true);
    expect(state.dailyBalance).toBe(200);
    expect(state.dailyResetAtMs).toBe(T0 + DAILY_WINDOW_MS);
  });

  it('never refills an unlimited plan', () => {
    const state = rollDailyBucket(
      { dailyBalance: 0, dailyLimit: 0, dailyResetAtMs: T0 - 1, unlimited: true },
      T0,
    );
    expect(state.rolled).toBe(false);
    expect(state.dailyBalance).toBe(0);
  });

  it('sets a window when the wallet has none instead of granting credits', () => {
    const state = rollDailyBucket({ dailyBalance: 7, dailyLimit: 200, dailyResetAtMs: null }, T0);
    expect(state.rolled).toBe(false);
    expect(state.dailyBalance).toBe(7);
    expect(state.dailyResetAtMs).toBe(T0 + DAILY_WINDOW_MS);
  });
});

describe('dailyDecision', () => {
  it('refuses a message that the daily bucket cannot cover, even with monthly credits left', () => {
    const decision = dailyDecision({ enforce: true, unlimited: false, remaining: 3, limit: 200, amount: 5 });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('daily_cap');
  });

  it('allows the same charge when the daily bucket covers it', () => {
    const decision = dailyDecision({ enforce: true, unlimited: false, remaining: 5, limit: 200, amount: 5 });
    expect(decision.allowed).toBe(true);
  });

  it('does not enforce for callers that did not ask (exports, analyses)', () => {
    const decision = dailyDecision({ enforce: false, unlimited: false, remaining: 0, limit: 200, amount: 20 });
    expect(decision.allowed).toBe(true);
  });

  it('does not enforce for an unlimited plan', () => {
    const decision = dailyDecision({ enforce: true, unlimited: true, remaining: 0, limit: 0, amount: 5 });
    expect(decision.allowed).toBe(true);
  });
});

describe('dailyCapMessage', () => {
  it('names the limit and does not promise a clock time we do not control', () => {
    const message = dailyCapMessage(200);
    expect(message).toContain('200');
    expect(message).not.toMatch(/\d{1,2}:\d{2}/);
  });
});

describe('wiring', () => {
  const route = readFileSync('app/api/chat/route.ts', 'utf8');

  it('the chat route enforces the daily bucket', () => {
    expect(route).toContain('enforceDaily: true');
    expect(route).toContain("code: 'daily_cap'");
  });

  it('a refused message costs nothing, because nothing is reserved before the wallet says yes', () => {
    // قرار 2026-12-07: المحفظة وحدها هي البوابة، فلا حجز أدوار يُرجَع.
    expect(route).not.toContain('reserveTurns');
    expect(route).not.toContain('releaseReservedTurns');
    // الرفض يقع قبل الخصم: الفرع يعود قبل إنشاء التسوية.
    const refusal = route.indexOf("reason === 'daily_cap'");
    const charge = route.indexOf('const charged = creditResult.charged');
    expect(refusal).toBeGreaterThan(-1);
    expect(charge).toBeGreaterThan(refusal);
  });

  it('the daily bucket can never bind before the monthly limit', () => {
    // لم يعد هناك حد يومي معروض، فدلو اليوم يساوي الحد الشهري: لا يمكن أن يمنع
    // رسالة كان الشهري سيسمح بها.
    for (const plan of Object.values(PLANS)) {
      expect(typeof plan.dailyCredits).toBe('number');
      expect(plan.dailyCredits, plan.id).toBeGreaterThanOrEqual(plan.monthlyCredits);
    }
    expect(PLANS.free.dailyCredits).toBe(100);
  });
});

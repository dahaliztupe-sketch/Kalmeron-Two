/**
 * رصيد الأسئلة الشهري: العدّاد، النفاد، وتجدّد الشهر.
 * الأرقام هنا من الإعدادات، لا أرقام حيّة مخترعة.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  councilEnabled,
  DEFAULT_CREDITS_PER_TURN,
  councilTurnCost,
  memoryTurnStore,
  monthlyTurnBudget,
  readTurnBalance,
  releaseTurns,
  reserveTurns,
  turnBudgetMessage,
  turnPeriod,
  type TurnStore,
} from '@/src/lib/llm/turn-budget';
import { PLANS } from '@/src/lib/billing/plans';

const LIMIT = 10;

describe('رصيد الأسئلة الشهري', () => {
  it('دور عادي واحد يزيد عدّاد الشهر بمقدار واحد فقط', async () => {
    const userId = `test-plain-${process.pid}-${Math.random().toString(36).slice(2)}`;
    const now = new Date('2026-12-06T19:00:00.000Z');

    const first = await reserveTurns({ userId, turns: 1, limit: LIMIT, store: memoryTurnStore, now });
    expect(first.allowed).toBe(true);
    expect(first.used).toBe(0);

    const second = await reserveTurns({ userId, turns: 1, limit: LIMIT, store: memoryTurnStore, now });
    expect(second.allowed).toBe(true);
    expect(second.used).toBe(1);
    expect(second.remaining).toBe(LIMIT - 2);

    // المخزن نفسه يقول ٢، والقراءة للعرض تقول ٢.
    expect(await memoryTurnStore.read(userId, turnPeriod(now).key)).toBe(2);
    const balance = await readTurnBalance({ userId, limit: LIMIT, store: memoryTurnStore, now });
    expect(balance.used).toBe(2);
    expect(balance.remaining).toBe(LIMIT - 2);
  });

  it('عند السقف يعيد الرسالة العربية ولا يرمي خطأ خادم', async () => {
    const userId = `test-cap-${process.pid}-${Math.random().toString(36).slice(2)}`;
    const now = new Date('2026-12-06T19:00:00.000Z');
    const cap = 2;

    await reserveTurns({ userId, turns: 1, limit: cap, store: memoryTurnStore, now });
    const second = await reserveTurns({ userId, turns: 1, limit: cap, store: memoryTurnStore, now });
    expect(second.allowed).toBe(true);

    // لا يرمي: يعيد قراراً.
    const blocked = await reserveTurns({ userId, turns: 1, limit: cap, store: memoryTurnStore, now });
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.used).toBe(cap);

    const message = turnBudgetMessage(blocked);
    expect(message).toContain('انتهى رصيد الأسئلة');
    expect(message).toContain('يتجدّد في');
    expect(message).toContain('لم يُفقد أي شيء');
    expect(message).toContain(String(cap));

    // قرار 2026-12-07: لم يبقَ مسار في التطبيق يردّ بهذه الرسالة. العدّاد صار
    // مكتبة فقط، والرفض من المحفظة وحدها. الرسالة تبقى مُختبَرة لأن سجلاً أو
    // قارئاً قديماً قد يعرضها، لكن لا مسار يستدعيها.
    const route = readFileSync('app/api/chat/route.ts', 'utf8');
    expect(route).not.toContain("code: 'turn_budget_exhausted'");
    // الجسم صار في src/lib/billing/refusal.ts وهو الذي يحمل
    // `credits_exhausted`؛ المسار يبنيه به.
    expect(route).toContain('creditRefusalBody(');
  });

  it('العدّاد يتجدّد على حدّ الشهر: شهر جديد = صفر', async () => {
    const userId = `test-period-${process.pid}-${Math.random().toString(36).slice(2)}`;
    const december = new Date('2026-12-31T23:59:00.000Z');
    const january = new Date('2027-01-01T00:00:30.000Z');

    expect(turnPeriod(december).key).toBe('2026-12');
    expect(turnPeriod(january).key).toBe('2027-01');
    expect(turnPeriod(december).resetsAt).toBe('2027-01-01T00:00:00.000Z');

    await reserveTurns({ userId, turns: 1, limit: LIMIT, store: memoryTurnStore, now: december });
    await reserveTurns({ userId, turns: 1, limit: LIMIT, store: memoryTurnStore, now: december });
    expect(await memoryTurnStore.read(userId, '2026-12')).toBe(2);

    const fresh = await reserveTurns({ userId, turns: 1, limit: LIMIT, store: memoryTurnStore, now: january });
    expect(fresh.allowed).toBe(true);
    expect(fresh.used).toBe(0);
    expect(fresh.period).toBe('2027-01');
    expect(fresh.remaining).toBe(LIMIT - 1);
  });

  it('يعيد المحاولة مرة واحدة قبل الفشل المفتوح، فلا يمرّ دور بلا عدّ صامتاً', async () => {
    const userId = `test-retry-${process.pid}-${Math.random().toString(36).slice(2)}`;
    const now = new Date('2026-12-06T19:00:00.000Z');
    let calls = 0;
    // أول قراءة تتعذّر (بداية باردة)، والثانية تنجح: المحاولة الثانية تُنقذ العدّ.
    const flaky: TurnStore = {
      async read(u, p) {
        calls += 1;
        if (calls === 1) throw new Error('cold_start');
        return memoryTurnStore.read(u, p);
      },
      increment: (u, p, by) => memoryTurnStore.increment(u, p, by),
    };

    const res = await reserveTurns({ userId, turns: 1, limit: LIMIT, store: flaky, now });
    expect(res.allowed).toBe(true);
    expect(res.degraded).toBeFalsy();
    expect(calls).toBe(2);
    expect(await memoryTurnStore.read(userId, turnPeriod(now).key)).toBe(1);

    // مخزن معطّل تماماً: الدور يكلّف شيئاً. يُعدّ في ذاكرة النسخة ويُعلَن
    // التدهور، بدل أن يمرّ بلا عدّ (الإعفاء الصامت جعل كل بداية باردة سقفاً
    // غير مُنفَّذ — تقرير التدقيق، البند 2).
    const broken: TurnStore = {
      async read() {
        throw new Error('store_down');
      },
      async increment() {
        throw new Error('store_down');
      },
    };
    const degraded = await reserveTurns({ userId, turns: 1, limit: LIMIT, store: broken, now });
    expect(degraded.allowed).toBe(true);
    expect(degraded.degraded).toBe(true);
    expect(degraded.store).toBe('memory');
    // العدّاد في الذاكرة زاد فعلاً: ١ من الدور السابق + ١ من المتدهور.
    expect(await memoryTurnStore.read(userId, turnPeriod(now).key)).toBe(2);
    // السبب يُسجَّل كما هو، فيقول السطر أي خطأ حدث لا مجرد "تعذّر".
    expect(degraded.degradedCause).toContain('store_down');

    // وبعد بلوغ السقف في الذاكرة، المخزن المعطّل نفسه يرفض: التدهور لا يعفي.
    const cappedUser = `test-degraded-cap-${process.pid}-${Math.random().toString(36).slice(2)}`;
    let last = await reserveTurns({ userId: cappedUser, turns: 1, limit: 1, store: broken, now });
    expect(last.allowed).toBe(true);
    last = await reserveTurns({ userId: cappedUser, turns: 1, limit: 1, store: broken, now });
    expect(last.allowed).toBe(false);
    expect(last.store).toBe('memory');
    expect(last.degraded).toBe(true);

    // وعند تعذّر العدّاد تقول قراءة العرض إن الرقم غير متاح بدل أن تعرض رصيداً كاملاً.
    const shown = await readTurnBalance({ userId, limit: LIMIT, store: broken, now });
    expect(shown.available).toBe(false);
    const ok = await readTurnBalance({ userId, limit: LIMIT, store: memoryTurnStore, now });
    expect(ok.available).toBe(true);

    // ولم يبقَ للعدّاد مسار يستدعيه: لا سطر تدهور في مسار المحادثة، لأن
    // المحفظة وحدها ترفض ولم يبقَ عدّ يمرّ بلا عدّ.
    const route = readFileSync('app/api/chat/route.ts', 'utf8');
    expect(route).not.toContain("msg: 'turn_budget_degraded'");
  });

  it('دور فشل بلا جواب يُرجع دوره المحجوز، فلا يُحسب سؤال لم يُجب', async () => {
    const userId = `test-release-${process.pid}-${Math.random().toString(36).slice(2)}`;
    const now = new Date('2026-12-06T19:00:00.000Z');

    const res = await reserveTurns({ userId, turns: 1, limit: LIMIT, store: memoryTurnStore, now });
    expect(res.allowed).toBe(true);
    expect(await memoryTurnStore.read(userId, turnPeriod(now).key)).toBe(1);

    // الدور فشل: يُرجع الحجز.
    const released = await releaseTurns({ userId, turns: 1, store: memoryTurnStore, now });
    expect(released.released).toBe(true);
    expect(await memoryTurnStore.read(userId, turnPeriod(now).key)).toBe(0);

    // ومسار المحادثة يُرجع الخصم نفسه، من المحفظة لا من العدّاد.
    const route = readFileSync('app/api/chat/route.ts', 'utf8');
    expect(route).not.toContain('releaseReservedTurns(reason)');
    expect(route).not.toContain('turn_budget_released');
    expect(route).toContain('refundCredits(charged, reason, turnId)');
  });

  it('القيم من الإعدادات: الرصيد مشتق من أرصدة الخطط، واللجنة مغلقة افتراضياً', () => {
    const expectedFree = Math.floor(Number(PLANS.free.monthlyCredits) / DEFAULT_CREDITS_PER_TURN);
    expect(monthlyTurnBudget('free', {})).toBe(expectedFree);

    // تجاوز صريح من الإعدادات يتقدّم على الافتراضي.
    expect(monthlyTurnBudget('free', { KALMERON_MONTHLY_TURNS_FREE: '42' })).toBe(42);
    // سعر الدور قابل للتغيير من الإعدادات أيضاً.
    expect(
      monthlyTurnBudget('free', { KALMERON_CREDITS_PER_TURN: '10' }),
    ).toBe(Math.floor(Number(PLANS.free.monthlyCredits) / 10));

    // السقوف المعلنة للخطط المدفوعة، والخطة المجانية كما كانت (مشتقة).
    expect(monthlyTurnBudget('starter', {})).toBe(246);
    expect(monthlyTurnBudget('pro', {})).toBe(493);
    expect(monthlyTurnBudget('founder', {})).toBe(1235);
    // رصيد واحد = رسالة واحدة: 100 ÷ 1.
    expect(monthlyTurnBudget('free', {})).toBe(100);
    // الإعدادات تسبق السقف المعلن.
    expect(monthlyTurnBudget('pro', { KALMERON_MONTHLY_TURNS_PRO: '9' })).toBe(9);

    expect(councilTurnCost({})).toBe(3);
    expect(councilTurnCost({ KALMERON_COUNCIL_TURN_COST: '5' })).toBe(5);
    expect(councilEnabled({})).toBe(false);
    expect(councilEnabled({ KALMERON_COUNCIL_ENABLED: '0' })).toBe(false);
    expect(councilEnabled({ KALMERON_COUNCIL_ENABLED: '1' })).toBe(true);
  });
});

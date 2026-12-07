/**
 * سقف المشروع اليومي: عدّاد واحد لكل يوم، يُفحص قبل كل نداء نموذج.
 *
 * هذه الاختبارات تفشل على الكود القديم: كان هناك حصة لكل مستخدم فقط
 * (`quota-ledger`)، فلم يكن شيء يمنع عشرة مستخدمين من استهلاك سقف المزوّد
 * اليومي قبل الظهر، ولا كان أحد يقول للمستخدم متى يعود.
 */
import { describe, it, expect } from 'vitest';
import {
  ProjectCapacityError,
  memoryProjectStore,
  nextProviderReset,
  nextUtcMidnight,
  projectCapacityFromError,
  projectCapacityMessage,
  projectDailyCap,
  providerCapacityMessage,
  resetLabelCairo,
  takeProjectRequest,
  utcDay,
  type ProjectUsageStore,
} from '@/src/lib/llm/project-budget';

const DAY_ONE = new Date('2026-12-07T09:00:00.000Z');
const DAY_TWO = new Date('2026-12-08T09:00:00.000Z');
const DAY_THREE = new Date('2026-12-09T09:00:00.000Z'); // لمستخدم في اختبار التدهور وحده

function freshStore(): ProjectUsageStore {
  const counts = new Map<string, number>();
  return {
    async read(day) {
      return counts.get(day) ?? 0;
    },
    async increment(day) {
      counts.set(day, (counts.get(day) ?? 0) + 1);
    },
  };
}

describe('takeProjectRequest', () => {
  it('allows requests up to the cap and refuses the one after it', async () => {
    const store = freshStore();
    const first = await takeProjectRequest({ cap: 2, store, now: DAY_ONE });
    const second = await takeProjectRequest({ cap: 2, store, now: DAY_ONE });
    const third = await takeProjectRequest({ cap: 2, store, now: DAY_ONE });

    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
    expect(third.allowed).toBe(false);
    expect(third.used).toBe(2);
    expect(third.cap).toBe(2);
    expect(third.store).toBe('memory');
  });

  it('starts a fresh counter on the next UTC day', async () => {
    const store = freshStore();
    await takeProjectRequest({ cap: 1, store, now: DAY_ONE });
    const blocked = await takeProjectRequest({ cap: 1, store, now: DAY_ONE });
    const tomorrow = await takeProjectRequest({ cap: 1, store, now: DAY_TWO });

    expect(blocked.allowed).toBe(false);
    expect(tomorrow.allowed).toBe(true);
    expect(tomorrow.used).toBe(1);
  });

  it('reports the moment the cap returns', async () => {
    const store = freshStore();
    const result = await takeProjectRequest({ cap: 1, store, now: DAY_ONE });
    expect(result.resetsAt.toISOString()).toBe(nextUtcMidnight(DAY_ONE).toISOString());
    expect(utcDay(DAY_ONE)).toBe('2026-12-07');
  });

  it('a store failure still counts and can refuse at the cap', async () => {
    // التدقيق، البند 2: الفشل المفتوح الصامت كان يعفي كل طلب عند تعذّر المخزن،
    // فسقف المشروع لا يُنفَّذ في أي بداية باردة. الآن يُعدّ في الذاكرة ويُعلَن.
    const broken: ProjectUsageStore = {
      async read() {
        throw new Error('firestore down');
      },
      async increment() {
        throw new Error('firestore down');
      },
    };
    // يوم خاص بهذا الاختبار: عدّاد الذاكرة مشترك داخل الملف، فلا نلوّث غيره.
    const first = await takeProjectRequest({ cap: 1, store: broken, now: DAY_THREE });
    expect(first.allowed).toBe(true);
    expect(first.store).toBe('memory');
    expect(first.degraded).toBe(true);

    const second = await takeProjectRequest({ cap: 1, store: broken, now: DAY_THREE });
    expect(second.allowed).toBe(false);
    expect(second.store).toBe('memory');
    expect(second.degraded).toBe(true);
  });

  it('uses the default cap of 450 when the environment says nothing', () => {
    expect(projectDailyCap({})).toBe(450);
    expect(projectDailyCap({ KALMERON_PROJECT_DAILY_REQUESTS: '120' })).toBe(120);
    expect(projectDailyCap({ KALMERON_PROJECT_DAILY_REQUESTS: '0' })).toBe(450);
  });
});

describe('capacity messages', () => {
  it('names the hour the project cap returns in Cairo time', () => {
    const message = projectCapacityMessage(nextUtcMidnight(DAY_ONE));
    expect(message).toContain('سعة اليوم');
    expect(message).toContain('لم يُخصم أي رصيد');
    // منتصف ليل UTC = ٢:٠٠ صباحاً بتوقيت القاهرة (UTC+2 في الشتاء).
    expect(resetLabelCairo(new Date('2026-12-08T00:00:00.000Z'))).toMatch(/٢:٠٠|2:00|٠٢:٠٠/);
    expect(message).toContain(resetLabelCairo(nextUtcMidnight(DAY_ONE)));
  });

  it('puts the provider reset at midnight Pacific, not at an invented hour', () => {
    const reset = nextProviderReset(DAY_ONE);
    const pacific = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(reset);
    expect(pacific.startsWith('00:00') || pacific.startsWith('24:00')).toBe(true);
    expect(reset.getTime()).toBeGreaterThan(DAY_ONE.getTime());
    expect(providerCapacityMessage(DAY_ONE)).toContain('مزوّد النموذج');
  });
});

describe('projectCapacityFromError', () => {
  it('finds the error through a wrapper and keeps its reset time', () => {
    const resetsAt = nextUtcMidnight(DAY_ONE);
    const inner = new ProjectCapacityError(resetsAt, 450, 450);
    const wrapped = Object.assign(new Error('orchestrator failed'), { cause: inner });
    const found = projectCapacityFromError(wrapped);
    expect(found).not.toBeNull();
    expect(found?.resetsAt.toISOString()).toBe(resetsAt.toISOString());
  });

  it('reads the reset time out of a message string', () => {
    const resetsAt = nextUtcMidnight(DAY_ONE);
    const found = projectCapacityFromError(
      `graph failed: ${new ProjectCapacityError(resetsAt, 450, 450).message}`,
    );
    expect(found?.resetsAt.toISOString()).toBe(resetsAt.toISOString());
    expect(found?.cap).toBe(450);
  });

  it('returns null for an unrelated error', () => {
    expect(projectCapacityFromError(new Error('boom'))).toBeNull();
  });
});

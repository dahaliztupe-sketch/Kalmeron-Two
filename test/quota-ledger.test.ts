import { describe, it, expect } from 'vitest';
import {
  isProModelId,
  memoryStore,
  proDailyAllowance,
  reserveModelCall,
  type UsageStore,
} from '@/src/lib/llm/quota-ledger';

/**
 * The project's daily PRO quota is shared by every user. Without a per-user
 * counter reserved before dispatch, one user can spend the day and everyone
 * after them gets a 429.
 */
describe('quota ledger', () => {
  it('recognises the expensive model and not the lighter one', () => {
    expect(isProModelId('gemini-3.8-flash')).toBe(true);
    expect(isProModelId('gemini-3.1-pro-preview')).toBe(true);
    expect(isProModelId('gemini-3.5-flash-lite')).toBe(false);
  });

  it('reads the allowance from the environment, defaulting to 4', () => {
    expect(proDailyAllowance({} as NodeJS.ProcessEnv)).toBe(4);
    expect(proDailyAllowance({ KALMERON_PRO_DAILY_ALLOWANCE: '7' } as NodeJS.ProcessEnv)).toBe(7);
    expect(proDailyAllowance({ KALMERON_PRO_DAILY_ALLOWANCE: 'nonsense' } as NodeJS.ProcessEnv)).toBe(4);
  });

  it('allows the allowance, then downgrades the next call before dispatch', async () => {
    const userId = 'user-allowance-test';
    const now = new Date('2026-12-06T10:00:00Z');

    for (let i = 0; i < 4; i++) {
      const r = await reserveModelCall({
        userId,
        modelId: 'gemini-3.8-flash',
        lighterModelId: 'gemini-3.5-flash-lite',
        allowance: 4,
        store: memoryStore,
        now,
      });
      expect(r.downgraded).toBe(false);
      expect(r.modelId).toBe('gemini-3.8-flash');
      expect(r.usedBefore).toBe(i);
    }

    const fifth = await reserveModelCall({
      userId,
      modelId: 'gemini-3.8-flash',
      lighterModelId: 'gemini-3.5-flash-lite',
      allowance: 4,
      store: memoryStore,
      now,
    });
    expect(fifth.downgraded).toBe(true);
    expect(fifth.modelId).toBe('gemini-3.5-flash-lite');
    expect(fifth.usedBefore).toBe(4);
  });

  it('keeps separate counters per user and per day', async () => {
    const store = memoryStore;
    const day1 = new Date('2026-12-06T10:00:00Z');
    const day2 = new Date('2026-12-07T10:00:00Z');

    const a = await reserveModelCall({ userId: 'user-a', modelId: 'gemini-3.8-flash', lighterModelId: 'lite', allowance: 1, store, now: day1 });
    const b = await reserveModelCall({ userId: 'user-b', modelId: 'gemini-3.8-flash', lighterModelId: 'lite', allowance: 1, store, now: day1 });
    const aNextDay = await reserveModelCall({ userId: 'user-a', modelId: 'gemini-3.8-flash', lighterModelId: 'lite', allowance: 1, store, now: day2 });

    expect(a.downgraded).toBe(false);
    expect(b.downgraded).toBe(false);
    expect(aNextDay.downgraded).toBe(false);
  });

  it('does not reserve anything for the lighter model', async () => {
    const r = await reserveModelCall({
      userId: 'user-light',
      modelId: 'gemini-3.5-flash-lite',
      lighterModelId: 'gemini-3.5-flash-lite',
      store: memoryStore,
    });
    expect(r.downgraded).toBe(false);
    expect(r.store).toBe('none');
  });

  it('fails open when the store throws, and says so', async () => {
    const broken: UsageStore = {
      async read() {
        throw new Error('firestore down');
      },
      async increment() {
        throw new Error('firestore down');
      },
    };
    const r = await reserveModelCall({
      userId: 'user-broken',
      modelId: 'gemini-3.8-flash',
      lighterModelId: 'gemini-3.5-flash-lite',
      allowance: 1,
      store: broken,
    });
    expect(r.downgraded).toBe(false);
    expect(r.modelId).toBe('gemini-3.8-flash');
    expect(r.store).toBe('none');
  });
});

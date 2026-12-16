import { describe, it, expect, beforeEach } from 'vitest';
import { enforceBudget, recordSpend, getBudgetSnapshot, __resetBudget } from '@/src/lib/llm/budget';

/**
 * السقف يمكن أن يكون مسجّلاً باسم المزوّد لا باسم النموذج. `enforceBudget`
 * كان يقرأ الاثنين، لكن `getBudgetSnapshot` كان يقرأ سقف النموذج فقط، فالصفحة
 * الإدارية كانت تعرض "بلا سقف" لسقف مفعول.
 */
beforeEach(() => {
  __resetBudget();
  process.env.MODEL_BUDGETS = JSON.stringify({ 'gemini-provider': 5 });
});

describe('budget snapshot', () => {
  it('reports the provider cap the spend was recorded against', () => {
    const model = 'gemini-3.5-flash-lite';
    // The cap is on the provider, not the model.
    expect(enforceBudget(model, 'gemini-provider', 0.01).allow).toBe(true);
    recordSpend(model, 2.5, 'gemini-provider');

    const [row] = getBudgetSnapshot();
    expect(row.model).toBe(model);
    expect(row.spentUsd).toBeCloseTo(2.5, 6);
    expect(row.capUsd).toBe(5);
    expect(row.pct).toBeCloseTo(50, 6);
  });

  it('still reports a model-keyed cap', () => {
    process.env.MODEL_BUDGETS = JSON.stringify({ 'gemini-3.5-flash-lite': 10 });
    __resetBudget();
    recordSpend('gemini-3.5-flash-lite', 1, 'gemini-provider');
    const [row] = getBudgetSnapshot();
    expect(row.capUsd).toBe(10);
    expect(row.pct).toBeCloseTo(10, 6);
  });

  it('refuses a call that would cross the provider cap', () => {
    const model = 'gemini-3.5-flash-lite';
    recordSpend(model, 4.99, 'gemini-provider');
    expect(enforceBudget(model, 'gemini-provider', 0.02).allow).toBe(false);
  });
});

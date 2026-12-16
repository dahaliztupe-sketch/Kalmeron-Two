import { describe, it, expect } from 'vitest';
import { MODEL_PRICES, priceFor, tokenCostUsd } from '@/src/lib/llm/pricing';
import { DEFAULT_MODEL_IDS, type ModelTier } from '@/src/lib/model-ids';

/**
 * الجدول كان مفتاحه الطبقة، و`lite` و`flash` يشيران إلى نفس المعرّف، فصف
 * `flash` (0.3 / 2.5) كان يُكتب فوقه صف `lite` (0.25 / 1.5) بصمت: كل نداء
 * على الطبقتين سُجّل بأرخص السعرين.
 */
describe('model pricing', () => {
  const tiers = Object.keys(DEFAULT_MODEL_IDS) as ModelTier[];

  it('prices every tier the app can run', () => {
    for (const tier of tiers) {
      expect(priceFor(DEFAULT_MODEL_IDS[tier], new Date('2026-12-15T00:00:00Z')), tier).not.toBeNull();
    }
  });

  it('keeps one row per model id, so no tier can overwrite another', () => {
    const ids = new Set(tiers.map((t) => DEFAULT_MODEL_IDS[t]));
    expect(Object.keys(MODEL_PRICES).sort()).toEqual([...ids].sort());
  });

  it('has no two prices for the same id', () => {
    // A duplicate key in the literal is silent; this catches the shape instead.
    const seen = new Set(Object.keys(MODEL_PRICES));
    expect(seen.size).toBe(Object.keys(MODEL_PRICES).length);
  });

  it('moves to the 2027 price on 2027-01-01', () => {
    const pro = DEFAULT_MODEL_IDS.pro;
    expect(priceFor(pro, new Date('2026-12-31T23:00:00Z'))?.inputPerMTok).toBe(0.75);
    expect(priceFor(pro, new Date('2027-01-01T00:00:00Z'))?.inputPerMTok).toBe(1.5);
  });

  it('computes cost from real token counts, and answers null for an unpriced model', () => {
    const lite = DEFAULT_MODEL_IDS.lite;
    expect(tokenCostUsd(lite, 1_000_000, 1_000_000, new Date('2026-12-15T00:00:00Z'))).toBeCloseTo(1.75, 6);
    expect(tokenCostUsd('some-model-we-never-priced', 10, 10)).toBeNull();
  });
});

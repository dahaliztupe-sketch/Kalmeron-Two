import { describe, it, expect } from 'vitest';
import { classifyTurnRoute, routingOverrideFromEnv } from '@/src/ai/orchestrator/routing';

/**
 * Routing decides whether a turn pays for the council. It is a heuristic on
 * purpose: replacing one wasted model call with another is not an improvement.
 * These cases pin the signals that decide it.
 */
describe('classifyTurnRoute', () => {
  it('sends a one-line factual question straight to the fast model', () => {
    const d = classifyTurnRoute({ message: 'اكتب جملة واحدة عن القاهرة' });
    expect(d.route).toBe('direct');
    expect(d.signal).toBe('short');
  });

  it('keeps a comparison on the council', () => {
    const d = classifyTurnRoute({ message: 'قارن بين التسعير الشهري والسنوي لمشروعي' });
    expect(d.route).toBe('council');
    expect(d.signal).toBe('comparison');
  });

  it('keeps a strategy question on the council', () => {
    const d = classifyTurnRoute({ message: 'ما استراتيجية التسعير المناسبة لمشروعي في السنة الأولى؟' });
    expect(d.route).toBe('council');
    expect(d.signal).toBe('strategy');
  });

  it('keeps a plan request on the council', () => {
    const d = classifyTurnRoute({ message: 'اعمل لي خطة لإطلاق المنتج' });
    expect(d.route).toBe('council');
    expect(d.signal).toBe('plan');
  });

  it('keeps a multi-option question on the council', () => {
    const d = classifyTurnRoute({ message: 'إيه الخيارات المتاحة قدامي للتمويل؟' });
    expect(d.route).toBe('council');
    expect(d.signal).toBe('options');
  });

  it('keeps a list-shaped request on the council', () => {
    const d = classifyTurnRoute({ message: 'عندي سؤال\n- أولاً عن التسعير\n- ثانياً عن التسويق' });
    expect(d.route).toBe('council');
    expect(d.signal).toBe('structured');
  });

  it('answers a greeting directly', () => {
    const d = classifyTurnRoute({ message: 'السلام عليكم' });
    expect(d.route).toBe('direct');
    expect(d.signal).toBe('greeting');
  });

  it('answers an empty message directly rather than spending on a council', () => {
    const d = classifyTurnRoute({ message: '   ' });
    expect(d.route).toBe('direct');
    expect(d.signal).toBe('empty');
  });

  it('lets the env override force either path', () => {
    expect(classifyTurnRoute({ message: 'قارن بين أ و ب', override: 'direct' }).route).toBe('direct');
    expect(classifyTurnRoute({ message: 'اكتب جملة', override: 'council' }).route).toBe('council');
  });

  it('reads the override from the environment, defaulting to auto', () => {
    expect(routingOverrideFromEnv({} as unknown as NodeJS.ProcessEnv)).toBe('auto');
    expect(routingOverrideFromEnv({ KALMERON_ROUTING: 'council' } as unknown as NodeJS.ProcessEnv)).toBe('council');
    expect(routingOverrideFromEnv({ KALMERON_ROUTING: 'DIRECT' } as unknown as NodeJS.ProcessEnv)).toBe('direct');
    expect(routingOverrideFromEnv({ KALMERON_ROUTING: 'nonsense' } as unknown as NodeJS.ProcessEnv)).toBe('auto');
  });
});

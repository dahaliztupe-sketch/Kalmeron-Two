/**
 * سجل تكلفة الدور: وثيقة واحدة لكل دور، تُجمع من نداءات النموذج نفسها.
 *
 * هذه الاختبارات تفشل على الكود القديم: التكلفة كانت تُقرأ من سطور `llm_call`
 * في سجل التشغيل، فلا رقم يبقى بعد انتهاء الطلب ولا يمكن أن يُسأل عنه.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  startTurnCost,
  recordTurnCostLine,
  settleTurnCost,
  setTurnCostWriter,
  runWithTurnCost,
  peekTurnCost,
  _resetTurnCostForTests,
  type TurnCostDoc,
} from '@/src/lib/llm/turn-cost';

function capture(): { docs: TurnCostDoc[] } {
  const docs: TurnCostDoc[] = [];
  setTurnCostWriter(async (doc) => {
    docs.push(doc);
  });
  return { docs };
}

beforeEach(() => {
  _resetTurnCostForTests();
});

describe('سجل تكلفة الدور', () => {
  it('يجمع تكلفة نداءات الدور ويعدّ سطورها ومزيج نماذجها', async () => {
    const { docs } = capture();
    startTurnCost({ turnId: 't1', userId: 'u1', planId: 'pro', mode: 'plain' });

    recordTurnCostLine({ agent: 'router', userId: 'u1', model: 'm1', costUsd: 0.001, inputTokens: 100, outputTokens: 10 });
    recordTurnCostLine({ agent: 'writer', userId: 'u1', model: 'm2', costUsd: 0.0004, inputTokens: 40, outputTokens: 4 });
    // نداء بلا رموز من المزوّد: يُعدّ سطراً ولا يُقدَّر رقمه.
    recordTurnCostLine({ agent: 'memory', userId: 'u1', model: 'm1', costSource: 'unavailable' });

    await settleTurnCost('t1', { outcome: 'kept' });

    expect(docs).toHaveLength(1);
    const doc = docs[0]!;
    expect(doc.turnId).toBe('t1');
    expect(doc.userId).toBe('u1');
    expect(doc.planId).toBe('pro');
    expect(doc.mode).toBe('plain');
    expect(doc.outcome).toBe('kept');
    expect(doc.costUsd).toBe(0.0014);
    expect(doc.lines).toBe(3);
    expect(doc.pricedLines).toBe(2);
    expect(doc.unpricedLines).toBe(1);
    expect(doc.modelMix).toEqual({ m1: 2, m2: 1 });
    expect(doc.agents).toEqual({ router: 1, writer: 1, memory: 1 });
    expect(doc.inputTokens).toBe(140);
    expect(doc.outputTokens).toBe(14);
  });

  it('أول تسوية هي التي تُثبّت الناتج، والتالية تحدّث المجموع فقط', async () => {
    const { docs } = capture();
    startTurnCost({ turnId: 't2', userId: 'u2' });
    recordTurnCostLine({ agent: 'a', userId: 'u2', model: 'm', costUsd: 0.002 });

    await settleTurnCost('t2', { outcome: 'refunded', refundReason: 'stream_error' });
    // نداء متأخر وصل بعد التسوية (اقتراحات أو استخراج ذاكرة).
    recordTurnCostLine({ agent: 'b', userId: 'u2', model: 'm', costUsd: 0.0002 });
    await settleTurnCost('t2', { outcome: 'kept' });

    const last = docs[docs.length - 1]!;
    expect(last.outcome).toBe('refunded');
    expect(last.refundReason).toBe('stream_error');
    expect(last.costUsd).toBe(0.0022);
    expect(last.lines).toBe(2);
  });

  it('نداء بلا دور مفتوح لا يُنسب ولا يُسجَّل', async () => {
    const { docs } = capture();
    recordTurnCostLine({ agent: 'a', userId: 'nobody', model: 'm', costUsd: 0.5 });
    await settleTurnCost('missing', { outcome: 'kept' });
    expect(docs).toHaveLength(0);
  });

  it('دور واحد مفتوح للمستخدم يستقبل السطر حتى لو ضاع سياق الدور', async () => {
    const { docs } = capture();
    startTurnCost({ turnId: 't3', userId: 'u3' });
    runWithTurnCost('', () => {
      recordTurnCostLine({ agent: 'a', userId: 'u3', model: 'm', costUsd: 0.001 });
    });
    await settleTurnCost('t3', { outcome: 'kept' });
    expect(docs[0]!.lines).toBe(1);
    expect(docs[0]!.unattributedLines).toBe(0);
  });

  it('دوران مفتوحان للمستخدم نفسه: السطر بلا سياق يُعدّ غير منسوب بدل أن يُخمَّن', async () => {
    const { docs } = capture();
    startTurnCost({ turnId: 't4', userId: 'u4' });
    startTurnCost({ turnId: 't5', userId: 'u4' });
    runWithTurnCost('', () => {
      recordTurnCostLine({ agent: 'a', userId: 'u4', model: 'm', costUsd: 0.001 });
    });

    const peek4 = peekTurnCost('t4');
    const peek5 = peekTurnCost('t5');
    expect(peek4?.unattributedLines).toBe(1);
    expect(peek5?.unattributedLines).toBe(1);
    expect(peek4?.lines).toBe(0);

    await settleTurnCost('t4', { outcome: 'kept' });
    expect(docs[0]!.lines).toBe(0);
    expect(docs[0]!.unattributedLines).toBe(1);
  });

  it('مزيج النماذج محدود المفاتيح فلا تكبر الوثيقة بلا سقف', async () => {
    const { docs } = capture();
    startTurnCost({ turnId: 't6', userId: 'u6' });
    for (let i = 0; i < 40; i += 1) {
      recordTurnCostLine({ agent: 'a', userId: 'u6', model: `model-${i}`, costUsd: 0.0001 });
    }
    await settleTurnCost('t6', { outcome: 'kept' });
    const doc = docs[0]!;
    // 16 مفتاحاً حقيقياً + __other، فلا تكبر الوثيقة مع كل نموذج جديد.
    expect(Object.keys(doc.modelMix).length).toBeLessThanOrEqual(17);
    expect(doc.modelMix.__other).toBe(40 - 16);
    expect(doc.lines).toBe(40);
  });
});

/**
 * دور المحادثة يترك وثيقة قبل أن يُسوَّى، لا بعده فقط.
 *
 * ما يثبته الملف: مسار `/api/chat` يفتح سجل التكلفة ثم يكتب لقطته الأولى
 * (`open`، تكلفة صفر) قبل أي عمل نموذج — كما يفعل مسار الدفق منذ #590. بلا
 * اللقطة، دور يقتله المنصّة (مهلة، نفاد ذاكرة، إعادة نشر) لا يترك أثراً في
 * `turn_costs` إطلاقاً، بينما الخصم وقع والمزوّد حسب رموزه.
 *
 * والاختبار الثاني يحمي الشرط الذي جعل اللقطة ممكنة: اللقطة لا تجمّد الناتج،
 * فتسوية بعدها تسجّل `kept` والتكلفة الحقيقية.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  startTurnCost,
  recordTurnCostLine,
  settleTurnCost,
  snapshotTurnCost,
  setTurnCostWriter,
  _resetTurnCostForTests,
  type TurnCostDoc,
} from '@/src/lib/llm/turn-cost';

let docs: TurnCostDoc[] = [];

beforeEach(() => {
  _resetTurnCostForTests();
  docs = [];
  setTurnCostWriter(async (doc) => {
    docs.push(doc);
  });
});

describe('snapshot then settle', () => {
  it('writes an open, zero-cost document first, and settling afterwards keeps the real cost', async () => {
    startTurnCost({ turnId: 'turn-1', userId: 'u-1', planId: 'free', mode: 'plain' });
    await snapshotTurnCost('turn-1');

    expect(docs).toHaveLength(1);
    expect(docs[0].outcome).toBe('open');
    expect(docs[0].costUsd).toBe(0);
    expect(docs[0].mode).toBe('plain');
    expect(docs[0].turnId).toBe('turn-1');

    recordTurnCostLine({
      agent: 'supervisor',
      userId: 'u-1',
      model: 'gemini-3.5-flash-lite',
      costUsd: 0.0001,
      inputTokens: 10,
      outputTokens: 5,
    });
    await settleTurnCost('turn-1', { outcome: 'kept' });

    const last = docs[docs.length - 1];
    // اللقطة لم تجمّد الناتج: هذا هو الشرط الذي كُتبت من أجله في #590.
    expect(last.outcome).toBe('kept');
    expect(last.costUsd).toBe(0.0001);
    expect(last.lines).toBe(1);
  });

  it('a snapshot with no settlement stays open, so a killed turn is visible as unknown', async () => {
    startTurnCost({ turnId: 'turn-2', userId: 'u-1', mode: 'plain' });
    await snapshotTurnCost('turn-2');
    expect(docs[0].outcome).toBe('open');
    expect(docs[0].costUsd).toBe(0);
  });
});

describe('the chat route takes the snapshot before any model work', () => {
  const route = readFileSync('app/api/chat/route.ts', 'utf8');

  it('awaits snapshotTurnCost right after startTurnCost', () => {
    const start = route.indexOf('startTurnCost({');
    // نفس المعرّف الذي يُفتح به السجل، لأن المغسلة تزاوج الوثيقتين بمعرّف واحد.
    const snap = route.indexOf('await snapshotTurnCost(turnId)');
    expect(start).toBeGreaterThan(-1);
    expect(snap).toBeGreaterThan(start);
  });

  it('takes it before the retrieval and model work that follows', () => {
    const snap = route.indexOf('await snapshotTurnCost(requestId)');
    const retrieval = route.indexOf('searchUserKnowledge(');
    expect(retrieval).toBeGreaterThan(-1);
    expect(snap).toBeLessThan(retrieval);
  });
});

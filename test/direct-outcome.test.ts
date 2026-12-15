/**
 * الدور الذي ينتهي بنص اعتذار ليس دوراً مُجاباً.
 *
 * ما يثبته هذا الملف: تصنيف مخرج النداء المباشر (المجلس مغلق، وهو الوضع
 * الافتراضي)، وأن المسار يرمي عند الفشل بدل أن يُعيد نص الاعتذار كجواب، وأن
 * الرمي يصل إلى استرداد الحجز في مسار المحادثة. النجاح الجزئي — مسودة حقيقية
 * مع فشل نداء — يبقى محسوباً.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { classifyDirectOutcome } from '@/src/ai/panel/outcome';

describe('classifyDirectOutcome', () => {
  it('جواب النداء المباشر يبقى جواباً', () => {
    const out = classifyDirectOutcome({
      text: 'جواب حقيقي',
      draft: '',
      fallback: 'حدث خطأ. يرجى المحاولة مجدداً.',
    });
    expect(out).toEqual({ kind: 'answer', text: 'جواب حقيقي', source: 'direct' });
  });

  it('النجاح الجزئي لا يُسترد: المسودة الحقيقية جواب ولو فشل النداء المباشر', () => {
    const out = classifyDirectOutcome({
      text: '',
      draft: 'مسودة الوكيل',
      fallback: 'حدث خطأ. يرجى المحاولة مجدداً.',
    });
    expect(out).toEqual({ kind: 'answer', text: 'مسودة الوكيل', source: 'draft' });
  });

  it('المخرج البديل المعلن جواباً حقيقياً يبقى محسوباً', () => {
    const out = classifyDirectOutcome({
      text: '',
      fallback: 'بطاقة أرقام حتمية',
      fallbackIsAnswer: true,
    });
    expect(out).toEqual({ kind: 'answer', text: 'بطاقة أرقام حتمية', source: 'fallback' });
  });

  it('نص الاعتذار وحده فشل، فيُسترد الدور', () => {
    const out = classifyDirectOutcome({
      text: '',
      draft: '',
      fallback: 'حدث خطأ في الردّ. يرجى المحاولة مجدداً.',
    });
    expect(out.kind).toBe('failure');
  });

  it('لا شيء عاد إطلاقاً فشل أيضاً', () => {
    expect(classifyDirectOutcome({}).kind).toBe('failure');
  });

  it('الفراغ ليس جواباً', () => {
    expect(classifyDirectOutcome({ text: '   ', draft: '  ', fallback: ' ' }).kind).toBe('failure');
  });
});

describe('المسار: الفشل يُرمى ويُسترد، ولا يُعاد كنص جواب', () => {
  const supervisor = readFileSync('src/ai/orchestrator/supervisor.ts', 'utf8');
  const route = readFileSync('app/api/chat/route.ts', 'utf8');

  it('النداء المباشر يرمي عند الفشل بدل إعادة نص الاعتذار', () => {
    expect(supervisor).toContain('throw directError ?? new AgentFailureError(');
    // السطر القديم كان يجعل الاعتذار جواباً، فيُخصم الدور مقابل رسالة خطأ.
    expect(supervisor).not.toContain("return opts.draft || opts.fallback || ''");
  });

  it('الخطأ الأصلي يُرمى بلا لفّ، فيبقى تصنيف رفض المزوّد ممكناً في المسار', () => {
    expect(supervisor).toContain('let directError: unknown;');
    expect(supervisor).toContain('directError = e;');
  });

  it('الخطأ في المسار ينتهي باسترداد الخصم من المحفظة، لا بخصم', () => {
    expect(route).toContain("await settleRefund('stream_error')");
    // بعد قرار 2026-12-07 لا عدّاد أدوار يُرجع: الردّ من المحفظة نفسها.
    expect(route).toContain('refundCredits(charged, reason, turnId)');
    expect(route).not.toContain('releaseReservedTurns(reason)');
  });
});

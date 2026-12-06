import { describe, it, expect } from 'vitest';
import { classifyCouncilOutcome, AgentFailureError } from '@/src/ai/panel/outcome';

const APOLOGY = 'حدث خطأ أثناء تداول المجلس داخل وكيل … يرجى المحاولة مجدداً.';

describe('classifyCouncilOutcome — الفشل ليس جواباً', () => {
  it('يعتبر غياب النتيجة فشلاً حتى لو أعاد المجلس نص اعتذار', () => {
    const out = classifyCouncilOutcome({
      hasResult: false,
      markdown: APOLOGY,
      fallback: APOLOGY,
      error: 'quota',
    });
    expect(out).toEqual({ kind: 'failure', reason: 'quota' });
  });

  it('لا يستخدم fallback كجواب إلا عند التصريح بأنه جواب حقيقي', () => {
    const out = classifyCouncilOutcome({
      hasResult: false,
      markdown: APOLOGY,
      fallback: 'جواب جاهز',
    });
    expect(out.kind).toBe('failure');
  });

  it('يقبل fallback حقيقياً مصرّحاً به', () => {
    const out = classifyCouncilOutcome({
      hasResult: false,
      markdown: APOLOGY,
      fallback: 'جواب جاهز',
      fallbackIsAnswer: true,
    });
    expect(out).toEqual({ kind: 'answer', text: 'جواب جاهز', source: 'fallback' });
  });

  it('يفضّل مسودة الوكيل على الفشل', () => {
    const out = classifyCouncilOutcome({ hasResult: false, markdown: APOLOGY, draft: 'مسودة' });
    expect(out).toEqual({ kind: 'answer', text: 'مسودة', source: 'draft' });
  });

  it('يمرّر نص المجلس كما هو عند النجاح', () => {
    const out = classifyCouncilOutcome({ hasResult: true, markdown: 'جواب المجلس' });
    expect(out).toEqual({ kind: 'answer', text: 'جواب المجلس', source: 'council' });
  });

  it('يعطي سبباً افتراضياً عند الفشل بدون سبب', () => {
    const out = classifyCouncilOutcome({ hasResult: false, markdown: APOLOGY });
    expect(out).toEqual({ kind: 'failure', reason: 'council_no_result' });
  });
});

describe('AgentFailureError', () => {
  it('يحمل اسم الوكيل والسبب', () => {
    const err = new AgentFailureError('general-chat', 'council_no_result');
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('AgentFailureError');
    expect(err.agent).toBe('general-chat');
    expect(err.reason).toBe('council_no_result');
  });
});

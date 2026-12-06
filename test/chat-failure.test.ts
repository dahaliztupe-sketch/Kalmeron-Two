/**
 * فشل الدور: خطأ واحد، بلا نسبة إلى وكيل، بلا أدوات تقييم.
 *
 * تفشل على السلوك القديم: كان الفشل يُعرض كفقاعة إجابة، فتحمل «نسخ» و«إجابة
 * جيدة/سيئة» وتُنسب إلى وكيل، فوق توست منفصل للخطأ نفسه.
 */
import { describe, it, expect } from 'vitest';
import {
  FAILURE_BODY,
  FAILURE_TITLE,
  bubbleAttribution,
  bubbleShowsActions,
  isFailureBubble,
} from '@/src/lib/chat/failure';

describe('isFailureBubble', () => {
  it('treats a failed turn and a timeout as failures', () => {
    expect(isFailureBubble({ role: 'assistant', failed: true, content: 'خطأ' })).toBe(true);
    expect(isFailureBubble({ role: 'assistant', timedOut: true })).toBe(true);
  });

  it('does not treat a delivered answer as a failure', () => {
    expect(isFailureBubble({ role: 'assistant', content: 'إجابة' })).toBe(false);
  });

  it('never classifies the user side as a failure', () => {
    expect(isFailureBubble({ role: 'user', content: 'سؤال', failed: true })).toBe(false);
  });
});

describe('bubbleShowsActions', () => {
  it('hides copy and feedback on a failure, even when it carries text', () => {
    expect(bubbleShowsActions({ role: 'assistant', failed: true, content: 'خطأ' })).toBe(false);
    expect(bubbleShowsActions({ role: 'assistant', timedOut: true, content: 'جزء' })).toBe(false);
  });

  it('shows them on a real answer', () => {
    expect(bubbleShowsActions({ role: 'assistant', content: 'إجابة' })).toBe(true);
  });

  it('shows nothing for an empty answer', () => {
    expect(bubbleShowsActions({ role: 'assistant', content: '   ' })).toBe(false);
  });
});

describe('bubbleAttribution', () => {
  it('does not attribute a failure to an agent', () => {
    expect(bubbleAttribution({ role: 'assistant', failed: true })).toBeNull();
    expect(bubbleAttribution({ role: 'assistant', timedOut: true })).toBeNull();
  });

  it('attributes a delivered answer to the assistant', () => {
    expect(bubbleAttribution({ role: 'assistant', content: 'إجابة' })).toBe('assistant');
  });

  it('does not attribute the user side at all', () => {
    expect(bubbleAttribution({ role: 'user', content: 'سؤال' })).toBeNull();
  });
});

describe('failure copy', () => {
  it('says nothing was charged and offers the next step', () => {
    expect(FAILURE_BODY).toContain('لم يُخصم رصيد');
    expect(FAILURE_BODY).toContain('جرّب');
  });

  it('has a title that is not an answer', () => {
    expect(FAILURE_TITLE.length).toBeGreaterThan(0);
    expect(FAILURE_TITLE).not.toMatch(/^إجابة/);
  });
});

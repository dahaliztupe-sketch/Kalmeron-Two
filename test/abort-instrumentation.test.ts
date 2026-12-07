import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * الإيقاف يُرجع الرصيد فقط حين لم يصل شيء يُقرأ.
 *
 * التعليق القديم في `cancel()` كان يقول «nothing was delivered» وهذا غير صحيح
 * حين يكون الجواب قد ظهر على الشاشة ثم أُوقف: المستخدم قرأ ما قرأ، والخصم رُجع.
 * القرار (2026-12-07): الحد ٢٠٠ حرف، وما بعده يبقى الخصم. والرقم يُسجَّل، فيُعرف
 * كم يكلّف الإيقاف بدل أن يُفترض.
 */
describe('a stopped turn is refunded only when almost nothing was delivered', () => {
  const route = readFileSync('app/api/chat/route.ts', 'utf8');

  it('counts the characters that actually reached the screen', () => {
    expect(route).toContain('deliveredChars');
    expect(route).toContain("if (event === 'delta')");
  });

  it('logs the abort with that count, and does not claim nothing was delivered', () => {
    // السطر نفسه انتقل إلى المعالج المشترك؛ الوصل هنا، والمحتوى هناك.
    const helper = readFileSync('src/lib/chat/abort-settlement.ts', 'utf8');
    expect(helper).toContain("msg: 'chat_aborted'");
    expect(helper).toContain('deliveredChars,');
    expect(route).toContain('log: (line) =>');
    // الجملة القديمة التي كانت تدّعي أن شيئاً لم يصل.
    expect(route).not.toContain('aborted mid-answer: nothing was delivered');
  });

  it('refunds a stop that landed before anything readable, keeps a stop after it', () => {
    // القرار (2026-12-07): إيقاف قبل أي جواب حقيقي لا يكلّف، وبعد الجواب يكلّف.
    // الحد يُمرَّر إلى المعالج المشترك، والقرار نفسه مختبَر سلوكياً في
    // test/abort-settlement.test.ts — هذا الملف يتحقق من الوصل فقط.
    expect(route).toContain('const ABORT_REFUND_MAX_DELIVERED_CHARS = 200;');
    expect(route).toContain('maxRefundableChars: ABORT_REFUND_MAX_DELIVERED_CHARS');
  });

  it('wires both signals that can mean "the visitor stopped"', () => {
    // الإيقاف في الإنتاج لم يكن يصل: cancel() لا يُستدعى عند قطع الاتصال أثناء
    // التوليد، فبقي الخصم بلا سطر في السجل. الآن إشارة الطلب تُوقّع أيضاً.
    expect(route).toContain("handleAbort('stream_cancel')");
    expect(route).toContain("handleAbort('request_signal')");
    expect(route).toContain('req.signal?.addEventListener');
    expect(route).toContain('createAbortHandler({');
  });
});

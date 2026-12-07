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
    expect(route).toContain("msg: 'chat_aborted'");
    // الجملة القديمة التي كانت تدّعي أن شيئاً لم يصل.
    expect(route).not.toContain('aborted mid-answer: nothing was delivered');
  });

  it('refunds a stop that landed before anything readable, keeps a stop after it', () => {
    // القرار (2026-12-07): إيقاف قبل أي جواب حقيقي لا يكلّف، وبعد الجواب يكلّف.
    expect(route).toContain('const ABORT_REFUND_MAX_DELIVERED_CHARS = 200;');
    expect(route).toContain('const refundable = deliveredChars <= ABORT_REFUND_MAX_DELIVERED_CHARS;');
    expect(route).toContain("await settleRefund('client_abort')");
    expect(route).toContain('settleKeep();');
  });
});

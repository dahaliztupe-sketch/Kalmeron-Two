import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * الإيقاف يُرجع الرصيد، وهذا قرار منتج لا قياس لما وصل.
 *
 * التعليق القديم في `cancel()` كان يقول «nothing was delivered» وهذا غير صحيح
 * حين يكون الجواب قد ظهر على الشاشة ثم أُوقف: المستخدم قرأ ما قرأ، والخصم رُجع.
 * القرار يبقى، لكن الرقم يُسجَّل، فيُعرف كم يكلّف بدل أن يُفترض.
 */
describe('an aborted turn is refunded, and the log says how much was delivered', () => {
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

  it('still refunds the abort: the behaviour did not change here', () => {
    expect(route).toContain("await settleRefund('client_abort')");
  });
});

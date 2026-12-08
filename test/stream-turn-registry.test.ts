import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

/**
 * الفجوة التي أثبتها الإنتاج 2026-12-08: مسار الدفق خصم ولم يكتب `chat_turns`.
 * فأي دور مدفوع من الواجهة (والواجهة تدفق) لا يعرفه زر الإيقاف (`not_found`)،
 * ولا تراه المغسلة، ويبقى سطره في `turn_costs` مفتوحاً إلى الأبد.
 *
 * هذه الاختبارات تحرس الخطوات الأربع التي تجعل الدفق مرئياً كمسار المحادثة:
 * الفتح، تسجيل ما وصل، التسوية عند النجاح، والتسوية عند الإرجاع.
 */
describe('stream route registers its turn', () => {
  const source = fs.readFileSync('app/api/chat/stream/route.ts', 'utf8');

  it('opens the turn with the charged breakdown', () => {
    expect(source).toMatch(/openTurn\(turnId, auth\.uid, charge\.charged/);
  });

  it('takes the turn id from the body before the header', () => {
    // الترويسة تُسقَط على الإنتاج، فيبقى زر الإيقاف لا يجد الدور.
    expect(source).toMatch(/body\.requestId/);
    expect(source).toMatch(/bodyRequestId \|\| req\.headers\.get\('X-Request-ID'\)/);
  });

  it('records what actually reached the screen, on the stop button line', () => {
    expect(source).toContain('noteDeliveredChars');
    expect(source).toContain('ABORT_REFUND_MAX_DELIVERED_CHARS');
    // لا عتبة ثانية في الملف: القاعدة واحدة، ورقمها في السجل.
    expect(source).not.toMatch(/deliveredChars\s*[<>]=?\s*\d{2,}/);
  });

  it('settles the record kept when the answer completes', () => {
    expect(source).toMatch(/settleTurnRecord\(turnId, 'kept'\)/);
  });

  it('settles the record refunded when nothing was delivered', () => {
    expect(source).toMatch(/settleTurnRecord\(turnId, 'refunded'\)/);
  });

  it('does not let a stop that already refunded be stamped kept', () => {
    // سطر التكلفة يقرأ الحالة بعد التسوية، فلا يدّعي خصماً رُدّ.
    expect(source).toMatch(/recordStatus === 'refunded'/);
  });
});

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

describe('a stop finds the record it is stopping', () => {
  const route = readFileSync('app/api/chat/route.ts', 'utf8');
  const page = readFileSync('app/(dashboard)/chat/page.tsx', 'utf8');

  // 2026-12-08, production: the stop posted turnId 6600a6e3 while the charge had
  // written its record under 4fa7108c, so claimAbort answered `not_found` and the
  // wallet stayed down a credit. One id on both sides is the fix.
  it('takes the turn id from the body as well as the header', () => {
    expect(route).toContain("const bodyRequestId = typeof payload.requestId === 'string' ? payload.requestId : '';");
    expect(route).toContain('const turnId = bodyRequestId || requestId;');
  });

  it('writes the record, the delivered count and the settlement under that one id', () => {
    // Since 2026-12-08 the record is written before the charge, so a stop in the
    // first second finds it; the charge is noted onto the same id afterwards.
    expect(route).toContain('await openTurn(turnId, userId, undefined, {');
    expect(route).toContain('await noteTurnCharge(turnId, charged ?? undefined);');
    expect(route).toContain("void settleTurnRecord(turnId, 'refunded');");
    expect(route).toContain("const status = await settleTurnRecord(turnId, 'kept');");
    expect(route).toContain('void noteDeliveredChars(turnId, deliveredChars);');
  });

  it('says in the log which id it used and where the id came from', () => {
    expect(route).toContain("msg: 'turn_open'");
    expect(route).toContain("idSource: bodyRequestId ? 'body' : headerId ? 'header' : 'generated'");
  });

  it('sends the id in the body, not only in a header', () => {
    expect(page).toContain('requestId: turnId,');
    expect(page).toContain('"X-Request-ID": turnId,');
  });
});

describe('the two paths that can give a credit back read the record first', () => {
  const route = readFileSync('app/api/chat/route.ts', 'utf8');

  // A turn can be settled from two places: the stop's own request, and the chat
  // request that keeps generating after the client leaves. Without reading the
  // record first, one can refund what the other already refunded, and the later
  // one can stamp `kept` over a wallet that was given back.
  it('skips a settlement refund when the stop already settled the turn', () => {
    expect(route).toContain('const already = await readTurnStatus(turnId);');
    expect(route).toContain("msg: 'turn_refund_skipped'");
  });

  it('records a refunded cost line when the request settles after a stop', () => {
    expect(route).toContain("msg: 'turn_settled_after_abort'");
    expect(route).toContain("{ outcome: 'refunded', refundReason: 'client_abort' }");
  });
});

describe('the record says what was actually delivered', () => {
  const route = readFileSync('app/api/chat/route.ts', 'utf8');

  // Only the first delta was ever written down, so a turn whose answer had
  // streamed to the end still looked refundable: the record held the length of
  // the first chunk. A stop then gave the credit back for an answer the user
  // had read. The fix is one more write, at the moment the total crosses the
  // limit the decision uses.
  it('writes the running total once it passes the refund limit', () => {
    expect(route).toContain('let deliveryPastLimit = false;');
    expect(route).toContain('} else if (!deliveryPastLimit && deliveredChars > ABORT_REFUND_MAX_DELIVERED_CHARS) {');
    expect(route).toContain('deliveryPastLimit = true;');
  });

  it('still writes the first delta, which is what a stop before any real answer reads', () => {
    expect(route).toContain('if (!deliveryNoted) {');
    expect(route).toContain('void noteDeliveredChars(turnId, deliveredChars);');
  });
});

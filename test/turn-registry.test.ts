import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * The stop decision, tested where it is decided.
 *
 * Production proved the old path dead: a stop never reaches the running chat
 * request, so the rule has to be evaluated by a separate request reading what
 * the chat request wrote down. These tests drive that record directly.
 */
const state: { doc: any } = { doc: null };

vi.mock('@/src/lib/firebase-admin', () => {
  const docRef = () => ({
    get: async () => ({ exists: !!state.doc, data: () => state.doc }),
    set: async (patch: any, opts?: { merge?: boolean }) => {
      state.doc = opts?.merge ? { ...(state.doc ?? {}), ...patch } : { ...patch };
    },
  });
  return {
    adminDb: {
      collection: () => ({ doc: docRef }),
      runTransaction: async (fn: any) =>
        fn({
          get: async (ref: any) => ref.get(),
          set: (ref: any, patch: any, opts?: any) => {
            void ref.set(patch, opts);
          },
        }),
    },
  };
});

vi.mock('@/src/lib/logger', () => {
  const stub: any = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
  stub.child = () => stub;
  return { logger: stub };
});

const {
  openTurn,
  noteDeliveredChars,
  claimAbort,
  releaseAbortClaim,
  settleTurnRecord,
  readTurnStatus,
  ABORT_REFUND_MAX_DELIVERED_CHARS,
} =
  await import('../src/lib/chat/turn-registry');

const USER = 'user-1';
const TURN = 'turn-1';

beforeEach(() => {
  state.doc = null;
});

describe('a stop, decided from the turn record', () => {
  it('refunds a stop before anything was delivered', async () => {
    await openTurn(TURN, USER);
    const claim = await claimAbort(TURN, USER);
    expect(claim.verdict).toBe('refund');
    expect(state.doc?.status).toBe('refunded');
    expect(state.doc?.refundReason).toBe('client_abort');
  });

  it('refunds at exactly the limit and keeps the charge one character past it', async () => {
    await openTurn(TURN, USER);
    await noteDeliveredChars(TURN, ABORT_REFUND_MAX_DELIVERED_CHARS);
    expect((await claimAbort(TURN, USER)).verdict).toBe('refund');

    state.doc = null;
    await openTurn(TURN, USER);
    await noteDeliveredChars(TURN, ABORT_REFUND_MAX_DELIVERED_CHARS + 1);
    expect((await claimAbort(TURN, USER)).verdict).toBe('too_late');
    expect(state.doc?.status).toBe('open');
  });

  it('carries the charge breakdown so the refund matches what was taken', async () => {
    await openTurn(TURN, USER, { daily: 0, monthly: 1, rollover: 0, unlimited: false });
    const claim = await claimAbort(TURN, USER);
    expect(claim.charged).toEqual({ daily: 0, monthly: 1, rollover: 0, unlimited: false });
  });

  it('records nothing charged when the caller has no breakdown', async () => {
    // الزائر لا يُخصم منه شيء: السجل يجب أن يقول ذلك، وإلا طلب زر الإيقاف
    // ردّ رسالة لم تُخصم. المبلغ صفر يجعل `refundCredits` يخرج قبل أي محفظة.
    await openTurn(TURN, 'guest-system');
    expect(state.doc?.charged).toEqual({ daily: 0, monthly: 0, rollover: 0, unlimited: false });
    const claim = await claimAbort(TURN, 'guest-system');
    expect(claim.verdict).toBe('refund');
    expect(claim.charged).toEqual({ daily: 0, monthly: 0, rollover: 0, unlimited: false });
  });

  it('never refunds twice', async () => {
    await openTurn(TURN, USER);
    expect((await claimAbort(TURN, USER)).verdict).toBe('refund');
    expect((await claimAbort(TURN, USER)).verdict).toBe('already_settled');
  });

  it('refuses a turn that belongs to someone else', async () => {
    await openTurn(TURN, 'someone-else');
    expect((await claimAbort(TURN, USER)).verdict).toBe('foreign');
    expect(state.doc?.status).toBe('open');
  });

  it('says so plainly when there is no record', async () => {
    expect((await claimAbort(TURN, USER)).verdict).toBe('not_found');
  });

  it('does not refund a turn that already ended as kept', async () => {
    await openTurn(TURN, USER);
    state.doc = { ...state.doc, status: 'kept' };
    expect((await claimAbort(TURN, USER)).verdict).toBe('already_settled');
  });

  it('puts the record back when the refund write failed', async () => {
    await openTurn(TURN, USER);
    await claimAbort(TURN, USER);
    expect(state.doc?.status).toBe('refunded');
    await releaseAbortClaim(TURN);
    expect(state.doc?.status).toBe('open');
  });
});

describe('a settled record is not overwritten by whoever arrives second', () => {
  // Production 2026-12-08: the stop refunded at 2.9s, then the request it had
  // left behind ran to `done` at 7.5s and settled the same turn `kept`. The
  // wallet was right and the record was a lie.
  it('keeps the refund when the request later settles the turn as kept', async () => {
    await openTurn(TURN, USER);
    const claim = await claimAbort(TURN, USER);
    expect(claim.verdict).toBe('refund');

    const after = await settleTurnRecord(TURN, 'kept');

    expect(after).toBe('refunded');
    expect(state.doc?.status).toBe('refunded');
  });

  it('settles an open turn, and the status reads back both before and after', async () => {
    await openTurn(TURN, USER);
    expect(await readTurnStatus(TURN)).toBe('open');

    const after = await settleTurnRecord(TURN, 'kept');

    expect(after).toBe('kept');
    expect(await readTurnStatus(TURN)).toBe('kept');
  });

  it('reports no record rather than inventing a status', async () => {
    expect(await readTurnStatus('no-such-turn')).toBeNull();
  });
});

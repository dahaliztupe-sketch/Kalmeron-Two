import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * التفويض كان المسار الوحيد بين مسارات الوكلاء الذي يعمل بلا خصم: يتحقق من
 * الهوية ثم يشغّل اختيار وكيل وتنفيذاً كاملاً مجاناً، بينما `/api/council` و
 * `/api/council/stream` يخصمان. الاختبار يثبت الخصم قبل أول نداء نموذج، وأن
 * الرصيد الصفري يُرفض قبل أي عمل، وأن السباق لا يمرّر طلبين على رصيد واحد،
 * وأن الزائر لا يصل أصلاً، وأن الفشل يردّ ما خُصم.
 */
const state = vi.hoisted(() => ({
  creditsAvailable: 5,
  chargeThrows: false,
  engineThrows: false,
  engineCalls: 0,
  consumeCalls: [] as { credits: number; label: string; turnId?: string }[],
  refunds: [] as { reason: string; turnId?: string }[],
  turns: [] as { kind: string; turnId: string; value?: unknown }[],
}));

vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: {
    verifyIdToken: async (t: string) => {
      if (t !== 'good') throw new Error('bad token');
      return { uid: 'user-1' };
    },
  },
}));

vi.mock('@/src/lib/security/rate-limit', () => ({
  rateLimit: () => ({ success: true, remaining: 5 }),
  rateLimitAgent: () => ({ allowed: true, remaining: 5 }),
  rateLimitResponse: () => new Response('{}', { status: 429 }),
}));

vi.mock('@/src/lib/logger', () => {
  const stub: any = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
  stub.child = () => stub;
  return { logger: stub, createRequestLogger: () => stub };
});

vi.mock('@/src/lib/model-ids', () => ({
  geminiModel: () => 'gemini-4-flash',
}));

vi.mock('@/src/ai/organization/delegation/engine', () => ({
  validateDelegationAuthority: () => ({ valid: true }),
  getDirectReports: () => [],
  getDelegationOrgChart: () => ({}),
  delegateTask: async () => {
    state.engineCalls += 1;
    if (state.engineThrows) throw new Error('model provider timed out');
    return {
      output: 'التحليل جاهز',
      delegationChain: [{ from: 'ceo', to: 'cash-runway', reasoning: 'الأنسب', latencyMs: 12 }],
      traceId: 'dlg_test',
      executedByAgent: 'cash-runway',
      initiatedByRole: 'CFO',
      totalLatencyMs: 1200,
    };
  },
}));

vi.mock('@/src/lib/billing/credit-manager', () => ({
  CreditManager: class {
    constructor(_userId: string) {}
    async consumeCredits(credits: number, label: string, _model: string, _x: number, _y: unknown, turnId?: string) {
      if (state.chargeThrows) throw new Error('firestore unavailable');
      state.consumeCalls.push({ credits, label, turnId });
      if (state.creditsAvailable < credits) {
        return {
          success: false,
          message: 'رصيدك غير كافٍ لهذا التفويض.',
          resetsAt: '2027-01-01T00:00:00.000Z',
          wallet: { beforeMonthly: state.creditsAvailable, beforeRollover: 0 },
        };
      }
      state.creditsAvailable -= credits;
      return {
        success: true,
        charged: { daily: 0, monthly: credits, rollover: 0, unlimited: false },
        wallet: { beforeMonthly: state.creditsAvailable + credits, beforeRollover: 0 },
      };
    }
    async refundCredits(charged: { monthly?: number }, reason: string, turnId?: string) {
      state.refunds.push({ reason, turnId });
      // الردّ يعيد ما خرج فعلاً من المحفظة، فيعود الرصيد كما كان.
      state.creditsAvailable += Number(charged?.monthly ?? 0);
      return { moved: { amount: Number(charged?.monthly ?? 0), scope: 'monthly' } };
    }
  },
}));

vi.mock('@/src/lib/chat/turn-registry', () => ({
  openTurn: async (turnId: string) => {
    state.turns.push({ kind: 'open', turnId });
    return true;
  },
  noteTurnCharge: async (turnId: string, value: unknown) => {
    state.turns.push({ kind: 'charge', turnId, value });
  },
  noteChargeFailed: async (turnId: string, cause: string) => {
    state.turns.push({ kind: 'charge_failed', turnId, value: cause });
  },
  settleTurnRecord: async (turnId: string, status: string) => {
    state.turns.push({ kind: 'settle', turnId, value: status });
    return status;
  },
}));

function post(body: unknown, token?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new NextRequest('http://localhost/api/delegate', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const valid = { delegatorRole: 'CFO', task: 'حلل التدفق النقدي للربع الثالث' };

beforeEach(() => {
  state.creditsAvailable = 5;
  state.chargeThrows = false;
  state.engineThrows = false;
  state.engineCalls = 0;
  state.consumeCalls = [];
  state.refunds = [];
  state.turns = [];
  vi.resetModules();
});

describe('POST /api/delegate charges like the council', () => {
  it('refuses a guest before any charge or any model call', async () => {
    const { POST } = await import('@/app/api/delegate/route');
    const res = await POST(post(valid));
    expect(res.status).toBe(401);
    expect(state.consumeCalls).toHaveLength(0);
    expect(state.engineCalls).toBe(0);

    const bad = await POST(post(valid, 'bad'));
    expect(bad.status).toBe(401);
    expect(state.consumeCalls).toHaveLength(0);
    expect(state.engineCalls).toBe(0);
  });

  it('charges one credit for a direct delegation and keeps it when the chain answers', async () => {
    const { POST } = await import('@/app/api/delegate/route');
    const res = await POST(post(valid, 'good'));
    expect(res.status).toBe(200);
    expect(state.consumeCalls).toHaveLength(1);
    expect(state.consumeCalls[0]).toMatchObject({ credits: 1, label: 'Delegation' });
    expect(state.consumeCalls[0].turnId).toMatch(/^delegate-/);
    expect(state.engineCalls).toBe(1);
    // الخصم مُسجَّل قبل التنفيذ، والسجل يُغلق بـ"محتفظ" بعد الجواب.
    expect(state.turns.some((t) => t.kind === 'charge')).toBe(true);
    expect(state.turns.filter((t) => t.kind === 'settle').map((t) => t.value)).toEqual(['kept']);
  });

  it('charges a second hop when sub-delegation is allowed', async () => {
    const { POST } = await import('@/app/api/delegate/route');
    const res = await POST(post({ ...valid, allowSubDelegation: true }, 'good'));
    expect(res.status).toBe(200);
    expect(state.consumeCalls[0]).toMatchObject({ credits: 2, label: 'Delegation' });
  });

  it('refuses a zero balance with 402 before running anything', async () => {
    state.creditsAvailable = 0;
    const { POST } = await import('@/app/api/delegate/route');
    const res = await POST(post(valid, 'good'));
    expect(res.status).toBe(402);
    const body = (await res.json()) as { code: string; remainingBalance?: number };
    expect(body.code).toBe('credits_exhausted');
    expect(body.remainingBalance).toBe(0);
    expect(state.engineCalls).toBe(0);
    expect(state.turns.some((t) => t.kind === 'charge_failed' && t.value === 'credits_exhausted')).toBe(true);
  });

  it('lets only one of two racing requests through a single credit', async () => {
    state.creditsAvailable = 1;
    const { POST } = await import('@/app/api/delegate/route');
    const [a, b] = await Promise.all([POST(post(valid, 'good')), POST(post(valid, 'good'))]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 402]);
    // عمل واحد فقط وقع، ولا رصيد سالب.
    expect(state.engineCalls).toBe(1);
    expect(state.creditsAvailable).toBe(0);
  });

  it('answers 503 and does no work when the wallet cannot be read', async () => {
    state.chargeThrows = true;
    const { POST } = await import('@/app/api/delegate/route');
    const res = await POST(post(valid, 'good'));
    expect(res.status).toBe(503);
    const body = (await res.json()) as { error: string; retryable?: boolean };
    expect(body.error).toBe('billing_unavailable');
    expect(body.retryable).toBe(true);
    expect(state.engineCalls).toBe(0);
  });

  it('gives the credits back when the chain fails', async () => {
    state.engineThrows = true;
    const { POST } = await import('@/app/api/delegate/route');
    const res = await POST(post(valid, 'good'));
    expect(res.status).toBe(500);
    expect(state.refunds).toHaveLength(1);
    expect(state.refunds[0]).toMatchObject({ reason: 'delegation_failed' });
    expect(state.turns.filter((t) => t.kind === 'settle').map((t) => t.value)).toEqual(['refunded']);
    // الرصيد عاد كما كان قبل الطلب (5): الخصم خرج ثم رجع.
    expect(state.creditsAvailable).toBe(5);
  });
});

/**
 * One guard for every user-facing AI route.
 *
 * Before this file each feature route (`/api/legal-ai`, `/api/financial-model`,
 * `/api/sales`, ...) carried its own copy of the same four steps: verify the
 * bearer token if there is one, apply an in-memory rate limit, call
 * `generateText` straight from the provider, and hope. None of them charged a
 * credit, none applied the Firestore guest cap, and none sanitized the fields it
 * pasted into a prompt. The same copy-paste also meant a fix in one route never
 * reached the other seventeen.
 *
 * `withMeteredAIGuard` does those steps once:
 *
 *   1. Identity: a verified `uid` from the bearer token, or an anonymous
 *      identity bucketed by IP (`guestIdentity`).
 *   2. Rate limit: the in-memory limiter, stricter for anonymous callers.
 *   3. Metering: anonymous callers draw on the Firestore guest cap for the
 *      route's bucket; signed-in callers are charged `credits` (one per turn by
 *      default) through `CreditManager`, and the charge is refunded when the
 *      handler fails before returning a usable response.
 *   4. Input hygiene: `ctx.sanitize()` strips prompt-injection markers
 *      (`sanitizeInput`) and masks PII (`redactPii`) before a value reaches a
 *      prompt, and `ctx.gateway()` gives the handler the `GatewayContext` that
 *      `safeGenerateText` / `safeGenerateObject` need, so the call is recorded
 *      in `turn_costs` with the provider's own token and cost numbers.
 *
 * A route that uses this cannot serve an anonymous request past the guest cap,
 * cannot serve a signed-in request without a wallet check, and cannot reach a
 * provider without going through the gateway.
 *
 * The charge is also written down before it is taken, in `chat_turns`. The
 * invocation is torn down when the platform deadline lands (measured for chat on
 * 2026-12-08), so the refund below only runs if the request survives to the end
 * of the handler - and the gateway's own default window (60 seconds per attempt,
 * one retry) is longer than the function ceiling. A charge with no record was
 * simply lost in that case. With the record, the stale-turn sweeper closes it
 * under the same rule as an abandoned chat turn.
 */
import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { adminAuth } from '@/src/lib/firebase-admin';
import { logger } from '@/src/lib/logger';
import { geminiModel } from '@/src/lib/model-ids';
import { rateLimit, rateLimitResponse } from '@/src/lib/security/rate-limit';
import { sanitizeInput } from '@/src/lib/security/prompt-guard';
import { redactPii } from '@/src/lib/security/pii-redactor';
import { consumeGuestQuota, guestIdentity, GUEST_CAP_MESSAGES, type GuestKind } from '@/src/lib/plan/guest-cap';
import {
  CreditManager,
  isBillingServiceUnavailable,
  type ChargedBreakdown,
} from '@/src/lib/billing/credit-manager';
import { creditRefusalBody } from '@/src/lib/billing/refusal';
import { refundLogFields } from '@/src/lib/chat/refund-log';
import {
  noteChargeFailed,
  noteTurnCharge,
  openTurn,
  settleTurnRecord,
} from '@/src/lib/chat/turn-registry';
import { safeGenerateText, type GatewayContext } from '@/src/lib/llm/gateway';
import {
  addCallUsage,
  emptyUsage,
  flushUsage,
  GUEST_USAGE_BUCKET,
  type UsageAccumulator,
} from '@/src/lib/billing/route-usage';

export interface MeteredAIGuardOptions {
  /** Label for the credit ledger and the gateway audit, e.g. `LegalAI`. */
  agent: string;
  /** Which Firestore daily guest bucket anonymous callers draw on. */
  guestKind?: GuestKind;
  /** Credits a signed-in caller pays for one request. Default 1. */
  credits?: number;
  /** Model recorded on the credit transaction line. */
  model?: string;
  /**
   * Routes that already required a signed-in caller keep doing so: an anonymous
   * request is refused with the same 401 it used to return, instead of being
   * handed a guest allowance it never had.
   */
  requireAuth?: boolean;
  /**
   * Mask phone numbers and emails before they reach a prompt. Default true.
   *
   * Injection screening is NOT covered by this flag and never turns off:
   * `sanitize()` always strips prompt-injection markers. This only decides
   * whether contact details are masked, because a legal contract or a business
   * template legitimately carries the parties' phone numbers and emails, and
   * `[هاتف]` in place of them corrupts the document the user asked for.
   */
  redactPii?: boolean;
  rateLimit: {
    /** Requests per window for a signed-in caller. */
    limit: number;
    /** Requests per window for an anonymous caller. Default: a third of `limit`. */
    guestLimit?: number;
    windowMs?: number;
  };
}

export interface MeteredContext {
  /** Verified uid, or null for an anonymous caller. */
  userId: string | null;
  isGuest: boolean;
  /** Sanitized prompt text: injection markers stripped, PII masked. */
  sanitize: (input: string) => string;
  /** Gateway context for `safeGenerateText` / `safeGenerateObject`. */
  gateway: () => GatewayContext;
  /** What was charged, so a handler can log it. Null for anonymous callers. */
  charge: { manager: CreditManager; charged: ChargedBreakdown } | null;
  /**
   * عدّاد استهلاك الطلب: `meteredText` يضيف إليه أرقام المزوّد، والغلاف يكتبه
   * في `usage_daily` بعد الردّ. مسار لا ينادي النموذج لا يضيف شيئاً.
   */
  usage: UsageAccumulator;
}

export type MeteredHandler = (req: NextRequest, ctx: MeteredContext) => Promise<NextResponse>;

/** Soft auth: a verified uid when the bearer token checks out, else anonymous. */
async function resolveIdentity(req: NextRequest): Promise<{ userId: string | null; isGuest: boolean }> {
  const header = req.headers.get('Authorization');
  if (header?.startsWith('Bearer ')) {
    try {
      const decoded = await adminAuth.verifyIdToken(header.slice('Bearer '.length).trim());
      return { userId: decoded.uid, isGuest: false };
    } catch {
      /* an expired or forged token is an anonymous caller, not an error */
    }
  }
  return { userId: null, isGuest: true };
}

export function withMeteredAIGuard(
  options: MeteredAIGuardOptions,
  handler: MeteredHandler,
): (req: NextRequest) => Promise<NextResponse> {
  const credits = options.credits ?? 1;
  const windowMs = options.rateLimit.windowMs ?? 60_000;
  const guestKind = options.guestKind ?? 'roles';
  const model = options.model ?? geminiModel('flash');

  return async function guarded(req: NextRequest): Promise<NextResponse> {
    const { userId, isGuest } = await resolveIdentity(req);

    const limited = rateLimit(req, {
      limit: isGuest
        ? (options.rateLimit.guestLimit ?? Math.max(1, Math.ceil(options.rateLimit.limit / 3)))
        : options.rateLimit.limit,
      windowMs,
      userId: isGuest ? undefined : (userId ?? undefined),
      scope: isGuest ? 'guest' : 'user',
    });
    if (!limited.success) return rateLimitResponse();

    if (isGuest && options.requireAuth) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }

    // A guest has no wallet, so the Firestore daily counter is the only bound
    // that survives a cold start. It fails closed, like the other guest surfaces.
    if (isGuest && !(await consumeGuestQuota(new Date(), guestKind, guestIdentity(req)))) {
      return NextResponse.json(
        { error: 'guest_cap', message: GUEST_CAP_MESSAGES[guestKind] },
        { status: 429 },
      );
    }

    // Written before the charge, so a kill later still leaves something to find.
    // A guest has no wallet and no record: settling one would create a document
    // for a turn that never existed.
    const recordOpened = !isGuest && !!userId;
    const turnId = `metered-${options.agent.toLowerCase()}-${randomUUID()}`;
    const closeTurn = async (status: 'kept' | 'refunded'): Promise<void> => {
      if (recordOpened) await settleTurnRecord(turnId, status);
    };
    let charge: { manager: CreditManager; charged: ChargedBreakdown } | null = null;
    if (!isGuest && userId) {
      await openTurn(turnId, userId, undefined, { chargePending: true });
      const manager = new CreditManager(userId);
      let result: Awaited<ReturnType<CreditManager['consumeCredits']>>;
      try {
        result = await manager.consumeCredits(credits, options.agent, model, 0, undefined, turnId);
      } catch (e) {
        if (isBillingServiceUnavailable(e)) {
          // The wallet could not be read: the balance was never checked, so
          // answering "no credits" would be a lie and serving the call would be
          // a free one. Same body the council route returns.
          logger.error({ msg: 'metered_route_billing_unavailable', agent: options.agent, userId });
          await noteChargeFailed(turnId, 'billing_unavailable');
          return NextResponse.json(
            {
              error: 'billing_unavailable',
              code: 'billing_unavailable',
              message: 'تعذّر التحقق من رصيدك الآن، فلم يبدأ الطلب. أعد المحاولة بعد قليل، ولن يُخصم منك شيء.',
              retryable: true,
            },
            { status: 503, headers: { 'Retry-After': '30' } },
          );
        }
        logger.error({
          msg: 'metered_route_charge_failed',
          agent: options.agent,
          userId,
          err: e instanceof Error ? e.message : String(e),
        });
        await noteChargeFailed(turnId, 'charge_failed');
        return NextResponse.json({ error: 'charge_failed', retryable: true }, { status: 500 });
      }
      if (!result.success) {
        await noteChargeFailed(turnId, 'credits_exhausted');
        return NextResponse.json(creditRefusalBody(result), { status: 402 });
      }
      if (result.charged) charge = { manager, charged: result.charged };
      // The amount that actually left the wallet, on the record, before any
      // provider call.
      await noteTurnCharge(turnId, result.charged ?? undefined);
    }

    // بلا هذا العدّاد يبقى استهلاك هذه المسارات خارج `usage_daily` تماماً:
    // لا محادثة هنا، فلا دور يُفتح ولا سطر يُجمع.
    const usage = emptyUsage();
    const usageBucket = isGuest || !userId ? GUEST_USAGE_BUCKET : userId;

    const ctx: MeteredContext = {
      userId,
      isGuest,
      usage,
      sanitize: (input: string) => {
        // Injection markers always go; PII only when the route asked for it.
        const screened = sanitizeInput(input);
        return options.redactPii === false ? screened : redactPii(screened).redacted;
      },
      gateway: () => ({ agent: options.agent, userId: userId ?? 'guest' }),
      charge,
    };

    let response: NextResponse;
    try {
      response = await handler(req, ctx);
    } catch (e) {
      const refunded = await refund(charge, options.agent, userId, 'handler_threw', turnId);
      // Only a refund that moved closes the record. A refund that failed leaves it
      // open, so the sweeper - not a lost write - decides its fate later.
      if (refunded) await closeTurn('refunded');
      logger.error({
        msg: 'metered_route_handler_threw',
        agent: options.agent,
        userId,
        err: e instanceof Error ? e.message : String(e),
      });
      // النداء الذي وقع قبل الرمي استُهلك عند المزوّد، فيُكتب وإن رُدّ الخصم.
      await flushUsage(usageBucket, usage);
      return NextResponse.json({ error: 'internal_error', retryable: true }, { status: 500 });
    }

    // A 5xx means the caller got nothing usable, so the charge goes back. A 4xx
    // is the caller's own bad request: also refunded, because no answer was
    // produced. Only a real answer keeps the credit.
    if (response.status >= 400) {
      const refunded = await refund(charge, options.agent, userId, `status_${response.status}`, turnId);
      if (refunded) await closeTurn('refunded');
    } else {
      await closeTurn('kept');
    }
    // الاستهلاك يُكتب في الحالتين: الخصم قد يُرَدّ، أما رموز المزوّد فلا يُرَدّ.
    await flushUsage(usageBucket, usage);
    return response;
  };
}

/**
 * Gives the charge back. Returns whether the credits actually moved, so the
 * caller only closes the turn record on a refund that happened: a failed refund
 * leaves the record open for the sweeper instead of claiming money came back.
 */
async function refund(
  charge: { manager: CreditManager; charged: ChargedBreakdown } | null,
  agent: string,
  userId: string | null,
  reason: string,
  turnId: string,
): Promise<boolean> {
  if (!charge) return false;
  try {
    const result = await charge.manager.refundCredits(
      charge.charged,
      `${agent.toLowerCase()}_${reason}`,
      turnId,
    );
    const fields = refundLogFields(charge.charged, result);
    if (fields.anomaly) {
      logger.error({ msg: 'metered_route_refund_wallet_missing', agent, userId, ...fields });
      return false;
    }
    logger.info({ msg: 'metered_route_refunded', agent, userId, reason, ...fields });
    return true;
  } catch (e) {
    logger.error({
      msg: 'metered_route_refund_failed',
      agent,
      userId,
      reason,
      cause: e instanceof Error ? e.message : String(e),
    });
    return false;
  }
}

/**
 * One text generation through the gateway, returning just the text.
 *
 * Feature routes only ever used `generateText(...)` for `text`. This keeps the
 * call site's shape (same args object, same destructured string) while making
 * the call go through `safeGenerateText`, so it lands in `turn_costs` with the
 * provider's own token and cost numbers and gets the injection/PII preflight.
 */
export async function meteredText(
  ctx: MeteredContext,
  args: Parameters<typeof safeGenerateText>[0],
): Promise<string> {
  const { result, meta } = await safeGenerateText(args, ctx.gateway());
  // أرقام المزوّد لهذا النداء تُجمع على الطلب، فتُكتب مرة واحدة في `usage_daily`.
  addCallUsage(ctx.usage, meta);
  return result.text;
}

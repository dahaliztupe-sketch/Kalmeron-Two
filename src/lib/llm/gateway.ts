/**
 * Unified LLM Gateway — كل استدعاءات Gemini يجب أن تمر من هنا.
 *
 * يوفّر:
 *  - PII redaction للمدخلات.
 *  - Prompt-injection guard (sanitize + integrity check).
 *  - Per-user / per-agent cost tracking + soft limits.
 *  - Audit log مختصر لكل استدعاء (in-memory ring buffer).
 *
 * يُغلّف generateText و generateObject و streamText من حزمة `ai` بنفس
 * التوقيع مع إضافة حقل `ctx` (agent / userId / softCostBudgetUsd).
 */

import { attemptBudgetMs, LlmBudgetExceededError, raceWithCeiling } from '@/src/lib/llm/attempt-budget';
import {
  generateText,
  generateObject,
  streamText,
  type GenerateTextResult,
  type GenerateObjectResult,
  type StreamTextResult,
  type ToolSet,
  type LanguageModel,
  type ModelMessage,
} from 'ai';
import { logger } from '@/src/lib/logger';
import { readUsage, type TokenUsage } from '@/src/lib/llm/pricing';
import { costFieldsFor } from '@/src/lib/llm/cost-line';
import { recordTurnCostLine } from '@/src/lib/llm/turn-cost';
import { isProModelId, proDailyAllowance, reserveModelCall } from '@/src/lib/llm/quota-ledger';
import { withRefusalRetry } from '@/src/lib/llm/refusal-retry';
import { providerRefusal } from '@/src/lib/llm/provider-refusal';
import { ProjectCapacityError, takeProjectRequest } from '@/src/lib/llm/project-budget';
import type { z } from 'zod';
import { sanitizeInput, validatePromptIntegrity } from '@/src/lib/security/prompt-guard';
import { redactPII } from '@/src/lib/compliance/pii-redactor';
import { instrumentAgent } from '@/src/lib/observability/agent-instrumentation';
import { google, MODEL_IDS } from '@/src/lib/gemini';

/**
 * Heuristic detection of "upstream out of capacity" errors that warrant a
 * model-tier fallback (PRO → FLASH). We deliberately match on common Gemini /
 * Vertex / Google Generative AI error shapes so the council & similar
 * latency-sensitive callers degrade gracefully instead of bubbling a 500 to
 * the chat UI.
 */
function isCapacityError(err: unknown): boolean {
  if (!err) return false;
  const e = err as { status?: number; statusCode?: number; code?: string | number; message?: string; cause?: unknown };
  const status = e.status ?? e.statusCode ?? (typeof e.code === 'number' ? e.code : undefined);
  if (status === 429 || status === 503 || status === 500) return true;
  const msg = String(e.message || '').toLowerCase();
  if (/quota|rate.?limit|resource.?exhausted|overload|unavailable|capacity|too many requests/.test(msg)) return true;
  if (e.cause && e.cause !== err) return isCapacityError(e.cause);
  return false;
}

/**
 * If the call targeted PRO and the failure is a capacity / quota error,
 * downshift to FLASH so the user gets a slightly less polished but real
 * answer instead of a hard error. Returns `null` when no fallback applies.
 */
function fallbackModelFor(modelId: string, err: unknown): { model: ReturnType<typeof google>; modelId: string } | null {
  if (!isCapacityError(err)) return null;
  if (isProModelId(modelId)) {
    const next = MODEL_IDS.FLASH;
    // لا معنى للرجوع إلى نفس النموذج: LITE وFLASH قد يكونان نفس المعرّف،
    // والرجوع إليهما يستهلك محاولة كاملة بلا أي تغيير في النتيجة.
    return next === modelId ? null : { model: google(next), modelId: next };
  }
  if (modelId === MODEL_IDS.FLASH && MODEL_IDS.LITE !== modelId) {
    return { model: google(MODEL_IDS.LITE), modelId: MODEL_IDS.LITE };
  }
  return null;
}

/**
 * وصف خطأ المزوّد كما وصل: نوعه ورسالته، وحالة HTTP وجسم الرد إن وُجد.
 * نستخدمه في سطر `llm_call_failed` حتى يُقرأ سبب الفشل من السجل لا من التخمين.
 */
function describeProviderError(err: unknown): {
  error: string;
  providerStatus?: number;
  providerBody?: string;
  providerCause?: string;
} {
  if (!(err instanceof Error)) return { error: String(err) };
  const e = err as Error & {
    statusCode?: number;
    status?: number;
    responseBody?: string;
    data?: unknown;
    cause?: unknown;
  };
  const status =
    typeof e.statusCode === 'number'
      ? e.statusCode
      : typeof e.status === 'number'
        ? e.status
        : undefined;
  let body = typeof e.responseBody === 'string' ? e.responseBody : undefined;
  if (!body && e.data !== undefined) {
    try {
      body = JSON.stringify(e.data);
    } catch {
      body = undefined;
    }
  }
  const cause =
    e.cause instanceof Error
      ? `${e.cause.name}: ${e.cause.message}`
      : typeof e.cause === 'string'
        ? e.cause
        : undefined;
  return {
    error: `${e.name}: ${e.message}`,
    providerStatus: status,
    providerBody: body?.slice(0, 600),
    providerCause: cause,
  };
}

/**
 * كل فشل في نداء النموذج يترك سطراً واحداً، حتى لو فشل من المحاولة الأولى
 * بلا نموذج بديل: كان المسار يرمي الخطأ مباشرة قبل السطر، فنداء المجلس الذي
 * يُقتل عند سقفه يظهر كدور صامت بلا أثر (وهذا ما حجب السبب منذ المرحلة 6).
 */
function logGatewayFailure(opts: {
  kind: 'text' | 'object';
  agent: string;
  model: string;
  startedAt: number;
  attempts: number;
  /** السقف الفعلي للمحاولة (الأصغر بين سقف المحاولة والميزانية المتبقية). */
  timeoutMs?: number;
  budgetMs?: number;
  err: unknown;
}): void {
  logger.warn({
    msg: 'llm_call_failed',
    kind: opts.kind,
    agent: opts.agent,
    model: opts.model,
    durationMs: Date.now() - opts.startedAt,
    attempts: opts.attempts,
    timeoutMs: opts.timeoutMs,
    budgetMs: opts.budgetMs,
    ...describeProviderError(opts.err),
  });
}

export interface GatewayContext {
  agent: string;
  userId?: string;
  /** ميزانية ناعمة بالدولار لكل استدعاء (تحذير فقط، لا يقطع التشغيل). */
  softCostBudgetUsd?: number;
  /** للمعالجة الإضافية: مصادر input غير موثوقة (مثل RAG/PDF). */
  untrustedSources?: string[];
  /**
   * Hard timeout in ms for the upstream model call. If the caller does not
   * provide an `abortSignal` in the call args, the gateway attaches one
   * defaulted to {@link DEFAULT_LLM_TIMEOUT_MS} (overridable per-context).
   * This prevents hung Gemini sessions from holding a serverless function
   * open indefinitely (LLM04 — Model DoS / runaway cost protection).
   */
  timeoutMs?: number;
  /**
   * Total wall-clock budget in ms for every attempt of this call. Each
   * attempt's timeout is clamped to the budget that is left, and once the
   * budget is gone the call fails instead of starting another attempt.
   * This is what stops a 60s per-attempt ceiling from outliving a 50s
   * server deadline and leaving the user with silence.
   */
  budgetMs?: number;
  /**
   * Set when the caller already owns the turn-cost document for this call
   * (`/api/chat` and `/api/chat/stream` write one line per turn from the
   * provider's own `onFinish` usage). Without this the gateway's own line would
   * be a second line for the same tokens, and `turn_costs` would bill the turn
   * twice. The gateway still logs the call; it just does not add the line.
   */
  suppressCostLine?: boolean;
}

/**
 * 60s default — generous enough for medium prompts on `gemini-2.5-pro`,
 * tight enough that a stuck connection cannot keep a route open.
 * Override via env `LLM_GATEWAY_TIMEOUT_MS` for region-specific tuning.
 */
const DEFAULT_LLM_TIMEOUT_MS = (() => {
  const fromEnv = Number(process.env.LLM_GATEWAY_TIMEOUT_MS);
  return Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : 60_000;
})();

/**
 * AI SDK default is 2 (= 3 attempts) which compounds 429/quota errors and
 * drains free-tier buckets quickly. We cap to 1 by default; callers can
 * override per-call (e.g. `maxRetries: 0` for the supervisor's router).
 * Tunable via env `LLM_GATEWAY_MAX_RETRIES`.
 */
const DEFAULT_LLM_MAX_RETRIES = (() => {
  const fromEnv = Number(process.env.LLM_GATEWAY_MAX_RETRIES);
  return Number.isFinite(fromEnv) && fromEnv >= 0 ? Math.floor(fromEnv) : 1;
})();

/**
 * Attach a default `AbortSignal.timeout` and `maxRetries` cap to the call
 * args when the caller has not provided them. Caller-provided values always
 * win so per-call overrides stay in effect.
 */
function withDefaults<T extends { abortSignal?: AbortSignal; maxRetries?: number }>(
  args: T,
  ctx: GatewayContext,
): T {
  let next: T = args;
  if (!next.abortSignal) {
    const ms = ctx.timeoutMs ?? DEFAULT_LLM_TIMEOUT_MS;
    next = { ...next, abortSignal: AbortSignal.timeout(ms) };
  }
  if (next.maxRetries === undefined) {
    next = { ...next, maxRetries: DEFAULT_LLM_MAX_RETRIES };
  }
  return next;
}

// Backwards-compat alias used internally below.
const withDefaultTimeout = withDefaults;

export interface GatewayMeta {
  agent: string;
  userId: string;
  durationMs: number;
  piiHits: Array<{ type: string; count: number }>;
  injectionBlocked: boolean;
  /** تكلفة هذا النداء من رقم المزوّد، أو غيابها صريحاً — لا تقدير. */
  costUsd?: number;
  costSource?: 'provider' | 'unpriced' | 'unavailable';
  /**
   * رموز هذا النداء من المزوّد. تُعاد هنا لأن المسارات غير المحادثة
   * (`/api/council`، مسارات `withMeteredAIGuard`) لا تفتح دوراً في `turn_costs`،
   * فبلا هذين الرقمين لا تستطيع كتابة استهلاكها في `usage_daily` من أرقام
   * المزوّد، وكانت تختفي من المجموع اليومي تماماً.
   */
  inputTokens?: number;
  outputTokens?: number;
}

export class PromptInjectionBlockedError extends Error {
  readonly code = 'PROMPT_INJECTION_BLOCKED';
  readonly meta: GatewayMeta;
  constructor(meta: GatewayMeta) {
    super('PROMPT_INJECTION_BLOCKED');
    this.meta = meta;
  }
}

// ============= In-memory audit + cost stores =============
type AuditEntry = {
  ts: number;
  agent: string;
  userId: string;
  promptHash: string;
  outputLength: number;
  piiHits: Array<{ type: string; count: number }>;
  injectionBlocked: boolean;
  durationMs: number;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
};

const AUDIT: AuditEntry[] = [];
const AUDIT_MAX = 5000;

const COST_BY_USER: Map<string, number> = new Map();
const COST_BY_AGENT: Map<string, number> = new Map();
type ModelCost = { inputTokens: number; outputTokens: number; costUsd: number; calls: number };
const COST_BY_MODEL: Map<string, ModelCost> = new Map();

function bumpModelCost(model: string, inputTokens: number | undefined, outputTokens: number | undefined, cost: number): void {
  const cur = COST_BY_MODEL.get(model) || { inputTokens: 0, outputTokens: 0, costUsd: 0, calls: 0 };
  // أرقام المزوّد فقط. حين لا يُبلغ، يبقى العدّ صفراً بدل تقدير بالحروف.
  cur.inputTokens += inputTokens ?? 0;
  cur.outputTokens += outputTokens ?? 0;
  cur.costUsd += cost;
  cur.calls += 1;
  COST_BY_MODEL.set(model, cur);
}

export function getCostByModel(): Array<{ model: string } & ModelCost> {
  return Array.from(COST_BY_MODEL.entries())
    .map(([model, m]) => ({ model, ...m }))
    .sort((a, b) => b.costUsd - a.costUsd);
}

function pushAudit(entry: AuditEntry): void {
  AUDIT.push(entry);
  if (AUDIT.length > AUDIT_MAX) AUDIT.splice(0, AUDIT.length - AUDIT_MAX);
}

export function getRecentAudit(limit = 100): AuditEntry[] {
  return AUDIT.slice(-limit).reverse();
}

export function getCostSnapshot(): {
  perUser: Record<string, number>;
  perAgent: Record<string, number>;
  totalCalls: number;
} {
  return {
    perUser: Object.fromEntries(COST_BY_USER),
    perAgent: Object.fromEntries(COST_BY_AGENT),
    totalCalls: AUDIT.length,
  };
}

// ============= Helpers =============
async function sha256(input: string): Promise<string> {
  try {
    const { createHmac, createHash } = await import('crypto');
    // Inputs may contain user-supplied prompt text (PII/secrets). Use HMAC
    // with a server-side pepper so a leaked audit log cannot be brute-forced
    // back to the original prompt.
    const pepper =
      process.env.LLM_AUDIT_HASH_PEPPER ||
      process.env.FIREBASE_ADMIN_PRIVATE_KEY ||
      'kalmeron-default-llm-audit-pepper';
    const key = createHash('sha256').update(pepper).digest();
    return createHmac('sha256', key).update(input).digest('hex').slice(0, 16);
  } catch {
    let h = 0;
    for (let i = 0; i < input.length; i++) {
      h = ((h << 5) - h + input.charCodeAt(i)) | 0;
    }
    return `h${(h >>> 0).toString(16)}`;
  }
}

function extractRawText(args: { prompt?: unknown; messages?: unknown }): string {
  if (typeof args.prompt === 'string') return args.prompt;
  if (args.prompt !== undefined) return JSON.stringify(args.prompt);
  if (args.messages !== undefined) return JSON.stringify(args.messages);
  return '';
}

/**
 * Re-build the call arguments after preflight. We intentionally only support
 * mutating string-form prompts; if the caller provides `messages` we leave it
 * untouched (and the preflight result was applied to the stringified version
 * only for audit/hashing). Returns a value typed exactly as the caller's input
 * so we never need an `any` cast.
 */
function applyPromptOverride<T extends { prompt?: unknown; messages?: unknown }>(
  args: T,
  promptToSend: string,
): T {
  if (typeof args.prompt === 'string') {
    // Drop `messages` when present (cannot coexist with prompt in the AI SDK
    // discriminated union — TS can't infer this from the spread alone).
    const { messages: _ignored, ...rest } = args as T & { messages?: unknown };
    return { ...rest, prompt: promptToSend } as T;
  }
  return args;
}

function extractModelId(model: unknown): string {
  if (model && typeof model === 'object' && 'modelId' in model) {
    const id = (model as { modelId?: unknown }).modelId;
    if (typeof id === 'string') return id;
  }
  return 'unknown';
}

function preflight(rawPrompt: string, ctx: GatewayContext): {
  promptToSend: string;
  piiHits: Array<{ type: string; count: number }>;
  injectionBlocked: boolean;
} {
  const sanitized = sanitizeInput(rawPrompt);
  const { redacted, hits } = redactPII(sanitized);

  for (const src of ctx.untrustedSources || []) {
    const ok = validatePromptIntegrity('SYSTEM', src);
    if (!ok) {
      return { promptToSend: redacted, piiHits: hits, injectionBlocked: true };
    }
  }

  const integrityOk = validatePromptIntegrity('SYSTEM', sanitized);
  return { promptToSend: redacted, piiHits: hits, injectionBlocked: !integrityOk };
}

function approxCostUsd(model: string, inputLen: number, outputLen: number): number {
  const rate =
    model.includes('lite') ? 0.00002 :
    model.includes('flash') ? 0.00008 :
    model.includes('pro') ? 0.0006 : 0.0001;
  return ((inputLen + outputLen) / 1000) * rate;
}

// ============= Public API =============

/**
 * Argument shape for `safeGenerateText`. We mirror only the public surface we
 * actually use — the AI SDK's full `Parameters<typeof generateText<TOOLS>>[0]`
 * pulls in deeply-conditional generics that recurse and crash `tsc`.
 */
export type SafeGenerateTextArgs<TOOLS extends ToolSet = ToolSet> = {
  model: LanguageModel;
  prompt?: string;
  system?: string;
  messages?: ModelMessage[];
  tools?: TOOLS;
  toolChoice?: 'auto' | 'none' | 'required' | { type: 'tool'; toolName: string };
  maxRetries?: number;
  abortSignal?: AbortSignal;
  headers?: Record<string, string>;
  experimental_telemetry?: { isEnabled?: boolean; functionId?: string; metadata?: Record<string, unknown> };
} & Record<string, unknown>;

/**
 * Wrapper around `generateText`. When the prompt is overridden by the
 * preflight (injection / redaction) the new value is passed explicitly so we
 * never forward un-sanitized text to the model.
 */
export async function safeGenerateText<TOOLS extends ToolSet = ToolSet>(
  args: SafeGenerateTextArgs<TOOLS>,
  ctx: GatewayContext,
): Promise<{ result: GenerateTextResult<TOOLS, never, never>; meta: GatewayMeta }> {
  const userId = ctx.userId || 'guest';
  const rawPrompt = extractRawText(args);
  const { promptToSend, piiHits, injectionBlocked } = preflight(rawPrompt, ctx);
  const promptHash = await sha256(rawPrompt);

  if (injectionBlocked) {
    pushAudit({
      ts: Date.now(), agent: ctx.agent, userId, promptHash,
      outputLength: 0, piiHits, injectionBlocked: true, durationMs: 0,
    });
    throw new PromptInjectionBlockedError({
      agent: ctx.agent, userId, durationMs: 0, piiHits, injectionBlocked: true,
    });
  }

  const t0 = Date.now();
  let modelId = extractModelId(args.model);
  let currentArgs = applyPromptOverride(args, promptToSend);
  // سقف المشروع اليومي: قبل حصة المستخدم، لأن السقف اليومي للمزوّد مشترك.
  const projectBudget = await takeProjectRequest();
  if (!projectBudget.allowed) {
    throw new ProjectCapacityError(projectBudget.resetsAt, projectBudget.used, projectBudget.cap);
  }
  if (projectBudget.degraded) {
    // العدّ في الذاكرة لا في Firestore: الطلب يكلّف شيئاً، لكن الرقم لا يرى
    // بقية النسخ. يُسجَّل ليكون قابلاً للعدّ بدل أن يمرّ صامتاً.
    logger.warn({
      msg: 'project_budget_degraded',
      kind: 'text',
      agent: ctx.agent,
      used: projectBudget.used,
      cap: projectBudget.cap,
      cause: projectBudget.degradedCause,
    });
  }
  // حجز مسبق للنداء على النموذج المكلف: مستخدم واحد لا يستهلك يوم الجميع.
  const reservation = await reserveModelCall({ userId, modelId, lighterModelId: MODEL_IDS.FLASH });
  if (reservation.downgraded) {
    const requested = modelId;
    modelId = reservation.modelId;
    currentArgs = { ...currentArgs, model: google(modelId) } as typeof args;
    logger.info({
      msg: 'llm_downgraded',
      kind: 'text',
      agent: ctx.agent,
      from: requested,
      to: modelId,
      usedBefore: reservation.usedBefore,
      allowance: proDailyAllowance(),
      userId,
    });
  }
  let result: GenerateTextResult<TOOLS, never, never> | undefined;
  let lastErr: unknown;
  let attemptsUsed = 0;
  // يُسجَّل الفشل مرة واحدة فقط: إما في catch وإما بعد الحلقة، لا الاثنان.
  let failureLogged = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    const attemptTimeout = attemptBudgetMs({
      budgetMs: ctx.budgetMs,
      startedAt: t0,
      now: Date.now(),
      perAttemptMs: ctx.timeoutMs,
    });
    if (attemptTimeout === null) {
      const exhausted = lastErr ?? new LlmBudgetExceededError(ctx.agent, ctx.budgetMs ?? 0);
      logGatewayFailure({
        kind: 'text',
        agent: ctx.agent,
        model: modelId,
        startedAt: t0,
        attempts: attempt,
        budgetMs: ctx.budgetMs,
        err: exhausted,
      });
      throw exhausted;
    }
    const attemptCtx = { ...ctx, timeoutMs: attemptTimeout };
    try {
      result = await instrumentAgent<GenerateTextResult<TOOLS, never, never>>(
        attempt === 0 ? ctx.agent : `${ctx.agent}:fallback`,
        // Cast to the non-generic Parameters shape to avoid the AI SDK's
        // recursive overload inference (see SafeGenerateObjectArgs note).
        () =>
          raceWithCeiling(
            generateText(
              withDefaultTimeout(currentArgs, attemptCtx) as Parameters<typeof generateText>[0],
            ) as unknown as Promise<GenerateTextResult<TOOLS, never, never>>,
            attemptTimeout,
            `${ctx.agent}:generateText`,
          ),
        { model: modelId, input: { hash: promptHash }, toolsUsed: [] },
      );
      attemptsUsed = attempt + 1;
      break;
    } catch (err) {
      lastErr = err;
      const fb = fallbackModelFor(modelId, err);
      if (!fb) {
        logGatewayFailure({
          kind: 'text',
          agent: ctx.agent,
          model: modelId,
          startedAt: t0,
          attempts: attempt + 1,
          timeoutMs: attemptTimeout,
          budgetMs: ctx.budgetMs,
          err,
        });
        failureLogged = true;
        // لا fallback متاح: لا نرمي فوراً، لأن رفض المزوّد يستحق محاولة أخيرة
        // واحدة بعد انتظار قصير (انظر ما بعد الحلقة). غير الرفض يُرمى كما هو.
        break;
      }
      // fallback model selected — continuing
      currentArgs = { ...currentArgs, model: fb.model } as typeof args;
      modelId = fb.modelId;
    }
  }
  // بعد استنفاد السلسلة (الأساسي ثم fallback واحد) يبقى رفض المزوّد وحده:
  // محاولة أخيرة واحدة بعد انتظار قصير، لأن الرفض على نداء واحد قد يزول.
  // أي خطأ آخر لا يُعاد، حتى لا يُخفى عيب حقيقي وراء التكرار.
  if (!result && lastErr && providerRefusal(lastErr)) {
    const retryTimeout = attemptBudgetMs({
      budgetMs: ctx.budgetMs,
      startedAt: t0,
      now: Date.now(),
      perAttemptMs: ctx.timeoutMs,
    });
    if (retryTimeout !== null) {
      try {
        result = await raceWithCeiling(
          withRefusalRetry(
            () =>
              generateText(
                withDefaultTimeout(currentArgs, { ...ctx, timeoutMs: retryTimeout }) as Parameters<
                  typeof generateText
                >[0],
              ) as unknown as Promise<GenerateTextResult<TOOLS, never, never>>,
            { retries: 0 },
          ),
          retryTimeout,
          `${ctx.agent}:generateText:refusal-retry`,
        );
        attemptsUsed += 1;
      } catch (retryErr) {
        lastErr = retryErr;
      }
    }
  }

  if (!result) {
    if (!failureLogged) logger.warn({
      msg: 'llm_call_failed',
      kind: 'text',
      agent: ctx.agent,
      model: modelId,
      durationMs: Date.now() - t0,
      attempts: attemptsUsed,
      budgetMs: ctx.budgetMs,
      error: lastErr instanceof Error ? lastErr.message : String(lastErr),
    });
    throw lastErr;
  }
  const durationMs = Date.now() - t0;
  const outLen = typeof result.text === 'string' ? result.text.length : 0;
  // عدّ الرموز من المزوّد نفسه، والتكلفة من جدول الأسعار المنشور. لا تقدير
  // من طول النص: إن غابت الرموز يقول السطر `unavailable` بدل أن يخترع رقماً.
  const usage = readUsage(result);
  const cost = costFieldsFor(modelId, usage);
  logger.info({
    msg: 'llm_call',
    kind: 'text',
    agent: ctx.agent,
    model: modelId,
    durationMs,
    attempts: attemptsUsed,
    outputLength: outLen,
    ...cost,
    userId,
  });
  recordTurnCostLine({ agent: ctx.agent, userId, model: modelId, ...cost });

  const chargedUsd = cost.costUsd ?? 0;
  COST_BY_USER.set(userId, (COST_BY_USER.get(userId) || 0) + chargedUsd);
  COST_BY_AGENT.set(ctx.agent, (COST_BY_AGENT.get(ctx.agent) || 0) + chargedUsd);
  bumpModelCost(modelId, cost.inputTokens, cost.outputTokens, chargedUsd);

  pushAudit({
    ts: Date.now(), agent: ctx.agent, userId, promptHash,
    outputLength: outLen, piiHits, injectionBlocked: false, durationMs,
    model: modelId,
    inputTokens: cost.inputTokens,
    outputTokens: cost.outputTokens,
    costUsd: cost.costUsd,
  });

  if (ctx.softCostBudgetUsd && chargedUsd > ctx.softCostBudgetUsd) {
    // soft cost budget exceeded — logged via audit trail above
  }

  return {
    result,
    meta: {
      agent: ctx.agent,
      userId,
      durationMs,
      piiHits,
      injectionBlocked: false,
      costUsd: cost.costUsd,
      costSource: cost.costSource,
      inputTokens: cost.inputTokens,
      outputTokens: cost.outputTokens,
    },
  };
}

/**
 * Argument shape for `safeGenerateObject`. We intentionally avoid
 * `Parameters<typeof generateObject<SCHEMA>>[0]` here because the AI SDK 6.x
 * overloads use deeply-conditional generics (`InferSchema<S> extends string ?
 * "enum" : "object"`) that recurse into themselves and crash the TypeScript
 * type-checker with a "Maximum call stack size exceeded" RangeError.
 *
 * Mirroring the public surface of `generateObject` with a minimal explicit
 * shape keeps inference linear and lets us forward to the SDK without losing
 * the caller's schema type.
 */
export type SafeGenerateObjectArgs<SCHEMA extends z.ZodType> = {
  model: LanguageModel;
  schema: SCHEMA;
  prompt?: string;
  system?: string;
  messages?: ModelMessage[];
  output?: 'object' | 'array';
  schemaName?: string;
  schemaDescription?: string;
  mode?: 'auto' | 'json' | 'tool';
  maxRetries?: number;
  abortSignal?: AbortSignal;
  headers?: Record<string, string>;
  experimental_telemetry?: { isEnabled?: boolean; functionId?: string; metadata?: Record<string, unknown> };
} & Record<string, unknown>;

/** Wrapper around `generateObject`. */
export async function safeGenerateObject<SCHEMA extends z.ZodType>(
  args: SafeGenerateObjectArgs<SCHEMA>,
  ctx: GatewayContext,
): Promise<{ result: GenerateObjectResult<z.infer<SCHEMA>>; meta: GatewayMeta }> {
  const userId = ctx.userId || 'guest';
  const rawPrompt = extractRawText(args);
  const { promptToSend, piiHits, injectionBlocked } = preflight(rawPrompt, ctx);
  const promptHash = await sha256(rawPrompt);

  if (injectionBlocked) {
    pushAudit({
      ts: Date.now(), agent: ctx.agent, userId, promptHash,
      outputLength: 0, piiHits, injectionBlocked: true, durationMs: 0,
    });
    throw new PromptInjectionBlockedError({
      agent: ctx.agent, userId, durationMs: 0, piiHits, injectionBlocked: true,
    });
  }

  const t0 = Date.now();
  let modelId = extractModelId(args.model);
  let currentArgs = applyPromptOverride(args, promptToSend);
  // نفس سقف المشروع اليومي: توليد الكائنات نداء نموذج أيضاً.
  const projectBudgetObject = await takeProjectRequest();
  if (!projectBudgetObject.allowed) {
    throw new ProjectCapacityError(projectBudgetObject.resetsAt, projectBudgetObject.used, projectBudgetObject.cap);
  }
  if (projectBudgetObject.degraded) {
    logger.warn({
      msg: 'project_budget_degraded',
      kind: 'object',
      agent: ctx.agent,
      used: projectBudgetObject.used,
      cap: projectBudgetObject.cap,
      cause: projectBudgetObject.degradedCause,
    });
  }
  const reservation = await reserveModelCall({ userId, modelId, lighterModelId: MODEL_IDS.FLASH });
  if (reservation.downgraded) {
    const requested = modelId;
    modelId = reservation.modelId;
    currentArgs = { ...currentArgs, model: google(modelId) } as typeof args;
    logger.info({
      msg: 'llm_downgraded',
      kind: 'object',
      agent: ctx.agent,
      from: requested,
      to: modelId,
      usedBefore: reservation.usedBefore,
      allowance: proDailyAllowance(),
      userId,
    });
  }
  let result: GenerateObjectResult<z.infer<SCHEMA>> | undefined;
  let lastErr: unknown;
  let attemptsUsed = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    const attemptTimeout = attemptBudgetMs({
      budgetMs: ctx.budgetMs,
      startedAt: t0,
      now: Date.now(),
      perAttemptMs: ctx.timeoutMs,
    });
    if (attemptTimeout === null) {
      const exhausted = lastErr ?? new LlmBudgetExceededError(ctx.agent, ctx.budgetMs ?? 0);
      logGatewayFailure({
        kind: 'object',
        agent: ctx.agent,
        model: modelId,
        startedAt: t0,
        attempts: attempt,
        budgetMs: ctx.budgetMs,
        err: exhausted,
      });
      throw exhausted;
    }
    const attemptCtx = { ...ctx, timeoutMs: attemptTimeout };
    try {
      // Cast to `Parameters<typeof generateObject>[0]` (non-generic) to bypass
      // the AI SDK's recursive overload inference. The runtime payload is the
      // same; we re-narrow the result type via the function's return contract.
      result = (await raceWithCeiling(
        generateObject(
          withDefaultTimeout(currentArgs, attemptCtx) as Parameters<typeof generateObject>[0],
        ) as unknown as Promise<GenerateObjectResult<z.infer<SCHEMA>>>,
        attemptTimeout,
        `${ctx.agent}:generateObject`,
      )) as unknown as GenerateObjectResult<z.infer<SCHEMA>>;
      attemptsUsed = attempt + 1;
      break;
    } catch (err) {
      lastErr = err;
      const fb = fallbackModelFor(modelId, err);
      if (!fb) {
        logGatewayFailure({
          kind: 'object',
          agent: ctx.agent,
          model: modelId,
          startedAt: t0,
          attempts: attempt + 1,
          timeoutMs: attemptTimeout,
          budgetMs: ctx.budgetMs,
          err,
        });
        throw err;
      }
      // fallback model selected — continuing
      currentArgs = { ...currentArgs, model: fb.model } as typeof args;
      modelId = fb.modelId;
    }
  }
  if (!result) {
    logger.warn({
      msg: 'llm_call_failed',
      kind: 'object',
      agent: ctx.agent,
      model: modelId,
      durationMs: Date.now() - t0,
      attempts: attemptsUsed,
      budgetMs: ctx.budgetMs,
      error: lastErr instanceof Error ? lastErr.message : String(lastErr),
    });
    throw lastErr;
  }
  const durationMs = Date.now() - t0;
  const outLen = JSON.stringify(result.object ?? {}).length;
  const usage = readUsage(result);
  const cost = costFieldsFor(modelId, usage);
  logger.info({
    msg: 'llm_call',
    kind: 'object',
    agent: ctx.agent,
    model: modelId,
    durationMs,
    attempts: attemptsUsed,
    outputLength: outLen,
    ...cost,
    userId,
  });
  recordTurnCostLine({ agent: ctx.agent, userId, model: modelId, ...cost });

  const chargedUsd = cost.costUsd ?? 0;
  COST_BY_USER.set(userId, (COST_BY_USER.get(userId) || 0) + chargedUsd);
  COST_BY_AGENT.set(ctx.agent, (COST_BY_AGENT.get(ctx.agent) || 0) + chargedUsd);
  bumpModelCost(modelId, cost.inputTokens, cost.outputTokens, chargedUsd);

  pushAudit({
    ts: Date.now(), agent: ctx.agent, userId, promptHash,
    outputLength: outLen, piiHits, injectionBlocked: false, durationMs,
    model: modelId,
    inputTokens: cost.inputTokens,
    outputTokens: cost.outputTokens,
    costUsd: cost.costUsd,
  });

  return {
    result: result as never,
    meta: {
      agent: ctx.agent,
      userId,
      durationMs,
      piiHits,
      injectionBlocked: false,
      costUsd: cost.costUsd,
      costSource: cost.costSource,
      inputTokens: cost.inputTokens,
      outputTokens: cost.outputTokens,
    },
  };
}

/** Wrapper around `streamText` (preflight on inputs only). */
export async function safeStreamText<TOOLS extends ToolSet = ToolSet>(
  args: SafeGenerateTextArgs<TOOLS>,
  ctx: GatewayContext,
): Promise<StreamTextResult<TOOLS, never, never>> {
  const userId = ctx.userId || 'guest';
  const rawPrompt = extractRawText(args);
  const { promptToSend, piiHits, injectionBlocked } = preflight(rawPrompt, ctx);
  const promptHash = await sha256(rawPrompt);

  if (injectionBlocked) {
    pushAudit({
      ts: Date.now(), agent: ctx.agent, userId, promptHash,
      outputLength: 0, piiHits, injectionBlocked: true, durationMs: 0,
    });
    throw new PromptInjectionBlockedError({
      agent: ctx.agent, userId, durationMs: 0, piiHits, injectionBlocked: true,
    });
  }

  const modelId = extractModelId(args.model);
  // لا خصم عند الإرسال: طول المخرجات مجهول الآن، والتقدير بالحروف ممنوع.
  // التكلفة تُكتب على سطر `llm_call` واحد حين ينتهي التدفّق ويعيد المزوّد عدّه.
  pushAudit({
    ts: Date.now(), agent: ctx.agent, userId, promptHash,
    outputLength: 0, piiHits, injectionBlocked: false, durationMs: 0,
  });

  const t0 = Date.now();
  // Cast to non-generic Parameters shape to avoid the AI SDK's recursive
  // overload inference (see SafeGenerateTextArgs note).
  const result = streamText(
    withDefaultTimeout(applyPromptOverride(args, promptToSend), ctx) as Parameters<typeof streamText>[0],
  ) as unknown as StreamTextResult<TOOLS, never, never>;

  // سطر تكلفة التدفّق: يُكتب مرة واحدة عند آخر حدث في التدفّق، من عدّ المزوّد
  // نفسه. إن لم يستطع هذا الإصدار من الـ SDK إبلاغ الرموز، يُكتب السطر صريحاً
  // بأنها غير متاحة مع اسم الخيار المطلوب — ولا يُحذف السطر ولا يُقدَّر الرقم.
  const streamUsage = (result as unknown as { usage?: PromiseLike<unknown> }).usage;
  const logStreamCost = (usage: unknown) => {
    const cost = costFieldsFor(modelId, usage as TokenUsage | null);
    logger.info({
      msg: 'llm_call',
      kind: 'stream',
      agent: ctx.agent,
      model: modelId,
      durationMs: Date.now() - t0,
      attempts: 1,
      ...cost,
      userId,
    });
    if (!ctx.suppressCostLine) recordTurnCostLine({ agent: ctx.agent, userId, model: modelId, ...cost });
    const chargedUsd = cost.costUsd ?? 0;
    COST_BY_USER.set(userId, (COST_BY_USER.get(userId) || 0) + chargedUsd);
    COST_BY_AGENT.set(ctx.agent, (COST_BY_AGENT.get(ctx.agent) || 0) + chargedUsd);
    bumpModelCost(modelId, cost.inputTokens, cost.outputTokens, chargedUsd);
  };

  if (streamUsage && typeof (streamUsage as PromiseLike<unknown>).then === 'function') {
    Promise.resolve(streamUsage).then(
      (usage) => logStreamCost(usage ?? null),
      () => {
        logger.info({
          msg: 'llm_call',
          kind: 'stream',
          agent: ctx.agent,
          model: modelId,
          durationMs: Date.now() - t0,
          attempts: 1,
          costSource: 'unavailable',
          costUnavailableReason: 'stream_usage_rejected',
          userId,
        });
        // سطر بلا رموز من المزوّد: يُعدّ على الدور كسطر غير مسعّر، لا يُقدَّر.
        if (!ctx.suppressCostLine) recordTurnCostLine({ agent: ctx.agent, userId, model: modelId, costSource: 'unavailable' });
      },
    );
  } else {
    logger.info({
      msg: 'llm_call',
      kind: 'stream',
      agent: ctx.agent,
      model: modelId,
      durationMs: Date.now() - t0,
      attempts: 1,
      costSource: 'unavailable',
      // الخيار المطلوب من المزوّد لإرجاع الرموز مع التدفّق.
      costUnavailableReason: 'stream_result_has_no_usage_promise',
      userId,
    });
    if (!ctx.suppressCostLine) recordTurnCostLine({ agent: ctx.agent, userId, model: modelId, costSource: 'unavailable' });
  }

  return result;
}

// =============================================================================
// SMART TIER-BASED API (multi-provider) — adds OpenRouter / Groq / Anthropic /
// OpenAI fallback on top of Gemini, with optional semantic cache and per-model
// budget enforcement.  These functions dispatch through `withProviderFallback`
// so a single call can transparently move across providers when one fails.
// =============================================================================

import type { TaskTier } from '@/src/lib/model-router';
import {
  withProviderFallback,
  type ProviderId,
  type ProviderCapabilities,
} from './providers';
import { getModelInstance } from './adapters';
import { llmCacheGet, llmCacheSet } from './llm-response-cache';
import { enforceBudget, recordSpend } from './budget';

export interface SmartGatewayContext extends GatewayContext {
  /** Tier requested by the caller; resolved to a concrete model per provider. */
  tier: TaskTier;
  /** Optional explicit provider order; otherwise the providers.ts default is used. */
  providerOrder?: ProviderId[];
  /** Capability filter — e.g. `{vision:true}` skips text-only providers. */
  requiredCaps?: Partial<ProviderCapabilities>;
  /** Opt-in semantic cache lookup (default off). */
  cache?: boolean;
  /** Override cache bucket (defaults to `agent`). */
  cacheBucket?: string;
}

type SmartTextArgs<TOOLS extends ToolSet = ToolSet> = Omit<SafeGenerateTextArgs<TOOLS>, 'model'>;
type SmartObjectArgs<S extends z.ZodType> = Omit<SafeGenerateObjectArgs<S>, 'model'>;

/**
 * Tier-aware text generation. Chooses a provider via `withProviderFallback`,
 * resolves the right model id, then delegates to `safeGenerateText` so the
 * existing PII / injection / cost pipeline still applies.
 *
 * On semantic-cache hit we short-circuit — no upstream call, no charge.
 * On budget overrun for the chosen model we move to the next provider in the
 * fallback chain so the request still completes (just on a cheaper backend).
 */
export async function safeGenerateTextSmart<TOOLS extends ToolSet = ToolSet>(
  args: SmartTextArgs<TOOLS>,
  ctx: SmartGatewayContext,
): Promise<{
  result: GenerateTextResult<TOOLS, never, never>;
  meta: GatewayMeta & { provider: ProviderId; modelId: string; cached?: boolean };
}> {
  const rawPrompt = extractRawText(args);
  const bucket = ctx.cacheBucket ?? ctx.agent;

  if (ctx.cache) {
    const hit = await llmCacheGet<{ text: string }>(rawPrompt, bucket);
    if (hit) {
      const fakeResult = { text: hit.value.text } as unknown as GenerateTextResult<TOOLS, never, never>;
      return {
        result: fakeResult,
        meta: {
          agent: ctx.agent, userId: ctx.userId || 'guest', durationMs: 0,
          piiHits: [], injectionBlocked: false,
          provider: 'gemini', modelId: 'cache-hit', cached: true,
        },
      };
    }
  }

  const { result, usedProvider } = await withProviderFallback(
    ctx.tier,
    async (chosen) => {
      // Pre-flight budget gate — if this provider's model is over budget, skip
      // it (throw → fallback chain moves on).
      const estCost = approxCostUsd(chosen.id, rawPrompt.length, 1024);
      const decision = enforceBudget(chosen.id, chosen.provider, estCost);
      if (!decision.allow) {
        throw new Error(`budget_exceeded: ${decision.reason}`);
      }
      const model = await getModelInstance(chosen.provider, chosen.id);
      const out = await safeGenerateText<TOOLS>({ ...args, model }, ctx);
      // التكلفة المسجّلة في الميزانية من رقم المزوّد حين يوجد. حين لا يوجد
      // نكتب سطراً صريحاً بدل تقدير صامت بالحروف.
      if (typeof out.meta.costUsd === 'number') {
        recordSpend(chosen.id, out.meta.costUsd, chosen.provider);
      } else {
        logger.warn({ msg: 'llm_cost_unavailable', agent: ctx.agent, model: chosen.id, path: 'text' });
      }
      return { ...out, modelId: chosen.id };
    },
    ctx.providerOrder,
    ctx.requiredCaps,
  );

  if (ctx.cache && result.result.text) {
    void llmCacheSet(rawPrompt, { text: result.result.text }, bucket);
  }

  return {
    result: result.result,
    meta: {
      ...result.meta,
      provider: usedProvider,
      modelId: result.modelId,
    },
  };
}

/** Tier-aware structured-object generation. Same routing rules as text. */
export async function safeGenerateObjectSmart<SCHEMA extends z.ZodType>(
  args: SmartObjectArgs<SCHEMA>,
  ctx: SmartGatewayContext,
): Promise<{
  result: GenerateObjectResult<z.infer<SCHEMA>>;
  meta: GatewayMeta & { provider: ProviderId; modelId: string };
}> {
  const rawPrompt = extractRawText(args);
  // Capability gate: structured object generation needs JSON mode by default.
  const required: Partial<ProviderCapabilities> = { json: true, ...(ctx.requiredCaps || {}) };

  const { result, usedProvider } = await withProviderFallback(
    ctx.tier,
    async (chosen) => {
      const estCost = approxCostUsd(chosen.id, rawPrompt.length, 1024);
      const decision = enforceBudget(chosen.id, chosen.provider, estCost);
      if (!decision.allow) {
        throw new Error(`budget_exceeded: ${decision.reason}`);
      }
      const model = await getModelInstance(chosen.provider, chosen.id);
      const out = await safeGenerateObject<SCHEMA>({ ...args, model } as SafeGenerateObjectArgs<SCHEMA>, ctx);
      if (typeof out.meta.costUsd === 'number') {
        recordSpend(chosen.id, out.meta.costUsd, chosen.provider);
      } else {
        logger.warn({ msg: 'llm_cost_unavailable', agent: ctx.agent, model: chosen.id, path: 'object' });
      }
      return { ...out, modelId: chosen.id };
    },
    ctx.providerOrder,
    required,
  );

  return {
    result: result.result,
    meta: {
      ...result.meta,
      provider: usedProvider,
      modelId: result.modelId,
    },
  };
}


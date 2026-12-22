import { verificationLinks } from '@/src/lib/plan/verification-links';
import { founderModel } from '@/src/lib/company/models';
import { NextRequest, NextResponse } from 'next/server';
import { ai } from '@/src/lib/gemini';
import { rateLimit, rateLimitResponse } from '@/src/lib/security/rate-limit';
import { adminAuth } from '@/src/lib/firebase-admin';
import { logger } from '@/src/lib/logger';
import { trackEventAsync } from '@/src/lib/analytics/track';
import xss from 'xss';
import { consumeGuestQuota, guestIdentity } from '@/src/lib/plan/guest-cap';
import { withTransientRetry } from '@/src/lib/llm/transient-retry';
import { buildPlanGrounding } from '@/src/lib/plan/grounding';
import { companyStageFor, stageFromIntake, stageProgress } from '@/src/lib/company/founder-stage-gate';
import {
  parseValidatedPlan,
  planToMarkdown,
  CompactPlanSchema,
  compactToPlan,
  extractJson,
} from '@/src/lib/plan/validated-plan';

/**
 * The access sentence inside both plan prompts. It has to match what actually
 * happened: the prompt used to claim "no web access" even after the route began
 * searching, and a model told it has no sources ignores the ones it is given.
 */
const ACCESS_RULE = (grounded: boolean) =>
  grounded
    ? 'A live web search was run for you just now; the numbered sources at the end of this prompt are real. Use only those for competitor, price and licence claims and cite the source number in brackets like [2]. Anything not in them stays basis "needs_check".'
    : 'You have no web access: name only competitors you are confident exist and mark them needs_check.';

const PLAN_PROMPT = (idea: string, industry: string, stage: string, grounded = false, sources = '') => `You are validating a startup idea for the Egyptian market. Be critical, not flattering.
Idea: "${idea}"
Industry: ${industry || 'unspecified'}. Stage: ${stage || 'unspecified'}.
Return ONLY one JSON object, no prose, with exactly these keys:
{"idea":string,"verdict":"proceed"|"refine"|"stop","verdictReason":string,"swot":{"strengths":[{"text":string,"basis":"assumption"|"user_fact"|"needs_check"}],"weaknesses":[...],"opportunities":[...],"threats":[...]},"targetCustomer":string,"competitors":[{"name":string,"note":string,"basis":"needs_check"}],"risks":[{"text":string,"basis":...}],"toVerify":[string],"scores":{"demand":number,"feasibility":number,"differentiation":number,"economics":number,"riskControl":number},"estimates":[{"label":string,"lowEgp":number,"highEgp":number,"note":string}],"nextSteps":[{"action":string,"costEgp":number|null,"days":integer}]}
Rules: all text in Arabic. Use basis "user_fact" only for things stated in the idea text, otherwise "assumption" or "needs_check". Do not invent statistics, market sizes, prices or competitor revenue. ${ACCESS_RULE(grounded)} toVerify lists 2 to 5 concrete facts the founder must check themselves before spending money (for example a license, a price, a competitor's current offer). 1 to 7 next steps, each doable in under 30 days, each with an estimated costEgp range midpoint or null. Score each criterion 0-100 independently and honestly (demand, feasibility for a solo founder, differentiation, economics, riskControl): a weak idea must score low somewhere, a strong one high; do not cluster every score near 50. The verdict label is derived from your scores by fixed thresholds, so score what you actually judge. Also give 2-3 Egyptian estimate ranges in EGP (first test cost, plausible selling price, monthly running cost) as low/high ranges labelled estimates to verify against the market, never as documented prices. Write simple correct Arabic (فصحى مبسطة), no Persian letters.${sources}`;

/**
 * Guests get the same honesty rules in a smaller shape: five short fields instead
 * of the full plan. The full schema asks for four SWOT lists, competitors, a
 * customer description and a step list in one JSON object, which the guest model
 * sometimes fails to close twice in a row, and the route then drops to prose.
 */
const COMPACT_PLAN_PROMPT = (idea: string, industry: string, stage: string, grounded = false, sources = '') => `You are validating a startup idea for the Egyptian market. Be critical, not flattering.
Idea: "${idea}"
Industry: ${industry || 'unspecified'}. Stage: ${stage || 'unspecified'}.
Return ONLY one JSON object with exactly these keys:
{"verdict":"proceed"|"refine"|"stop","verdictReason":string,"risks":[{"text":string,"basis":"assumption"|"user_fact"|"needs_check"}],"toVerify":[string],"scores":{"demand":number,"feasibility":number,"differentiation":number,"economics":number,"riskControl":number},"estimates":[{"label":string,"lowEgp":number,"highEgp":number,"note":string}],"nextSteps":[{"action":string,"costEgp":number|null,"days":integer}]}
Rules: all text in Arabic. 1 to 3 risks, 1 to 3 toVerify items (concrete facts the founder must check before spending money), 1 to 3 next steps, each doable in under 30 days. Use basis "user_fact" only for things stated in the idea, and never copy the founder's own sentence as a risk: a risk is something that could go wrong. The verdictReason must name the one or two concrete reasons (budget, legal, competition, execution) in plain, correctly spelled Arabic. Re-read your Arabic for spelling mistakes before answering. Do not invent statistics, market sizes or competitor revenue as facts. Score each criterion 0-100 independently and honestly (demand, feasibility for a solo founder, differentiation, economics, riskControl): a weak idea must score low somewhere, a strong one high; do not cluster every score near 50. The verdict label is derived from your scores by fixed thresholds, so score what you actually judge. Also give 2-3 Egyptian estimate ranges in EGP (first test cost, plausible selling price, monthly running cost) as low/high ranges labelled estimates to verify against the market, never as documented prices. Write simple correct Arabic (فصحى مبسطة), no Persian letters. ${ACCESS_RULE(grounded)} No text outside the JSON object.${sources}`;

/**
 * The compact shape as a JSON Schema, handed to Gemini as structured output.
 * The prompt alone was not enough: the guest model answered in fluent Arabic
 * prose on roughly half the live runs, and both attempts failed the same way.
 * With the schema the API constrains the tokens, so "no text outside the JSON"
 * stops being something the model has to remember.
 */
const COMPACT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['proceed', 'refine', 'stop'] },
    verdictReason: { type: 'string' },
    risks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          basis: { type: 'string', enum: ['assumption', 'user_fact', 'needs_check'] },
        },
        required: ['text', 'basis'],
      },
    },
    toVerify: { type: 'array', items: { type: 'string' } },
    scores: {
      type: 'object',
      properties: {
        demand: { type: 'number' }, feasibility: { type: 'number' },
        differentiation: { type: 'number' }, economics: { type: 'number' },
        riskControl: { type: 'number' },
      },
      required: ['demand', 'feasibility', 'differentiation', 'economics', 'riskControl'],
    },
    estimates: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' }, lowEgp: { type: 'number' },
          highEgp: { type: 'number' }, note: { type: 'string' },
        },
        required: ['label', 'lowEgp', 'highEgp', 'note'],
      },
    },
    nextSteps: {
      type: 'array',
      items: {
        type: 'object',
        properties: { action: { type: 'string' }, costEgp: { type: ['number', 'null'] }, days: { type: 'integer' } },
        required: ['action', 'costEgp', 'days'],
      },
    },
  },
  required: ['verdict', 'verdictReason', 'risks', 'toVerify', 'scores', 'estimates', 'nextSteps'],
};

/**
 * Soft auth: same pattern as /api/council. Guests get a stricter rate
 * limit (3/min) so anonymous traffic cannot drain LLM credits unbounded.
 */
async function softAuth(req: NextRequest): Promise<{ userId: string; isGuest: boolean }> {
  const auth = req.headers.get('Authorization');
  if (auth?.startsWith('Bearer ')) {
    try {
      const dec = await adminAuth.verifyIdToken(auth.slice(7).trim());
      return { userId: dec.uid, isGuest: false };
    } catch {
      /* fall through */
    }
  }
  return { userId: 'guest', isGuest: true };
}

export async function POST(request: NextRequest) {
  const { userId, isGuest } = await softAuth(request);
  const rl = rateLimit(request, {
    limit: isGuest ? 3 : 10,
    windowMs: 60_000,
    userId: isGuest ? undefined : userId,
    scope: isGuest ? 'guest' : 'user',
  });
  if (!rl.success) return rateLimitResponse();
  if (isGuest) {
    logger.warn({ event: 'ideas_analyze_guest_call', path: '/api/ideas/analyze' }, 'ideas_analyze_guest_call');
  }

  // Guests: bounded daily spend and the cheaper model. Signed-in users keep the pro model.
  if (isGuest && !(await consumeGuestQuota(new Date(), "plans", guestIdentity(request)))) {
    return NextResponse.json({ error: 'guest_cap', message: 'بلغ تحليل الأفكار المجاني حدّه اليومي المشترك. سجّل الدخول للمتابعة الآن، أو عد بعد منتصف الليل بتوقيت القاهرة.' }, { status: 429 });
  }
  const model = founderModel(isGuest);

  try {
    const body = await request.json();
    const ideaDesc = xss(String(body.ideaDesc ?? '').slice(0, 5000));
    const industry = xss(String(body.industry ?? '').slice(0, 200));
    const startup_stage = xss(String(body.startup_stage ?? '').slice(0, 100));

    if (!ideaDesc || typeof ideaDesc !== 'string' || !ideaDesc.trim()) {
      return NextResponse.json({ error: 'ideaDesc is required' }, { status: 400 });
    }

    // P0-3: the core plan searches before it writes. Three queries, a hard time
    // ceiling, and an honest flag when nothing came back.
    const grounding =
      body.format === 'plan'
        ? await buildPlanGrounding(ideaDesc, industry)
        : { ok: false, sources: [], queries: [], promptBlock: '', error: 'not_requested' as string | undefined };
    const planSources = grounding.ok ? grounding.sources : [];
    if (body.format === 'plan') {
      logger.info(
        { event: 'ideas_plan_grounding', grounded: grounding.ok, sources: planSources.length, reason: grounding.error },
        'ideas_plan_grounding',
      );
    }

    // P0-5: the plan used to end at a step list. The founder now also gets the
    // stage they are in, the number that moves them on, and three tasks.
    const founderStage = stageFromIntake(startup_stage);
    const progress = stageProgress(founderStage);
    const stageGate = {
      stage: founderStage,
      companyStage: companyStageFor(founderStage),
      labelAr: progress.current.labelAr,
      purposeAr: progress.current.purposeAr,
      exit: progress.current.exit,
      tasks: progress.current.tasks,
      next: progress.next ? { stage: progress.next.id, labelAr: progress.next.labelAr } : null,
      met: progress.met,
      unmet: progress.unmet,
    };

    let guestFailReason = '';
    if (body.format === 'plan' && isGuest) {
      // Smaller shape first for guests: easier to satisfy, same honesty fields.
      let feedback = '';
      // Why the structured path gave up, carried into the degraded response so the
      // failure can be diagnosed from outside: the three causes need different fixes
      // and look identical to a caller.
      let failReason = '';
      // First attempt constrains the output with a JSON Schema. If the API rejects
      // the schema (an older model id, a shape it will not take), the retry runs
      // without it rather than losing the call.
      let useSchema = true;
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const resp = await withTransientRetry(() =>
            ai.models.generateContent({
              model,
              contents:
                COMPACT_PLAN_PROMPT(ideaDesc, industry, startup_stage, grounding.ok, grounding.promptBlock) + feedback,
              config: {
                responseMimeType: 'application/json',
                ...(useSchema ? { responseJsonSchema: COMPACT_JSON_SCHEMA } : {}),
              },
            }),
          );
          const raw = (resp.text || '').trim();
          let parsedJson: unknown;
          try {
            parsedJson = extractJson(raw);
          } catch {
            // Unparseable text is a retry, not a dead end: the call itself worked.
            failReason = `not_json:${raw.slice(0, 1) === '{' ? 'brace_unclosed' : 'prose'}`;
            logger.warn({ event: 'ideas_compact_plan_not_json', attempt }, 'ideas_compact_plan_not_json');
            feedback = '\n\nThe previous answer was not valid JSON. Return only one JSON object with the exact keys, double-quoted, no text outside it.';
            continue;
          }
          const compact = CompactPlanSchema.safeParse(parsedJson);
          if (compact.success) {
            const plan = compactToPlan(compact.data, ideaDesc);
            logger.info({ event: 'ideas_compact_plan_ok', attempt }, 'ideas_compact_plan_ok');
            trackEventAsync({ event: 'plan_generated', userId: isGuest ? null : userId, properties: { guest: isGuest, path: 'compact', grounded: grounding.ok } });
            return NextResponse.json({
              result: planToMarkdown(plan),
              plan,
              compact: true,
              verification: verificationLinks(plan.toVerify),
              grounded: grounding.ok,
              sources: planSources,
              stageGate,
            });
          }
          failReason = `shape:${compact.error.issues[0]?.path?.join('.') ?? ''}:${compact.error.issues[0]?.message ?? ''}`;
          logger.warn(
            { event: 'ideas_compact_plan_parse_failed', attempt, issues: compact.error.issues.slice(0, 5) },
            'ideas_compact_plan_parse_failed',
          );
          feedback = '\n\nThe previous answer was not valid JSON for the required shape. Return only one JSON object with the exact keys, double-quoted, no text outside it.';
        } catch (err) {
          failReason = `call:${useSchema ? 'schema' : 'plain'}:${String((err as Error)?.message ?? err).slice(0, 100)}`;
          logger.warn(
            { err, event: 'ideas_compact_plan_call_failed', attempt, schema: useSchema },
            'ideas_compact_plan_call_failed',
          );
          if (useSchema) {
            useSchema = false;
            feedback = '';
            continue;
          }
          break;
        }
      }
      guestFailReason = failReason;
      logger.warn({ event: 'ideas_compact_plan_failed', fallback: 'prose', failReason }, 'ideas_compact_plan_failed');
    }

    if (body.format === 'plan' && !isGuest) {
      // Up to 3 attempts: a signed-in run on a weak idea fell to prose after two bad answers.
      // Each retry carries the failure reason.
      let feedback = '';
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const planResp = await ai.models.generateContent({
            model,
            contents: PLAN_PROMPT(ideaDesc, industry, startup_stage, grounding.ok, grounding.promptBlock) + feedback,
            config: { responseMimeType: 'application/json' },
          });
          const parsed = parseValidatedPlan(planResp.text || '');
          if (parsed.ok) {
            trackEventAsync({ event: 'plan_generated', userId: isGuest ? null : userId, properties: { guest: isGuest, path: 'full', grounded: grounding.ok } });
            return NextResponse.json({
              result: planToMarkdown(parsed.plan),
              plan: parsed.plan,
              verification: verificationLinks(parsed.plan.toVerify),
              grounded: grounding.ok,
              sources: planSources,
              stageGate,
            });
          }
          logger.warn({ event: 'ideas_plan_parse_failed', attempt, reason: parsed.error }, 'ideas_plan_parse_failed');
          feedback = `\n\nThe previous answer was not valid. Reason: ${String(parsed.error).slice(0, 200)}. Return only one valid JSON object that follows the required shape exactly, with double-quoted keys and no text outside it.`;
        } catch (err) {
          logger.warn({ err, event: 'ideas_plan_call_failed', attempt }, 'ideas_plan_call_failed');
          break;
        }
      }
      // Fall through to the free-form markdown analysis below.
    }

    const response = await ai.models.generateContent({
      model,
      contents: `I have a startup idea. Please validate it aggressively for the Egyptian market. 
        Idea: "${ideaDesc}"
        My Target Industry is: ${industry} and Phase is ${startup_stage}.
        
        ${ACCESS_RULE(grounding.ok)} Do not invent statistics, market sizes, prices or competitor figures; say when something is an assumption and list what the founder must verify.
        ${grounding.promptBlock}
        Respond in professional, formal Arabic (الفصحى المعاصرة). Structure your response beautifully with Markdown:
        1. SWOT Analysis (نقاط القوة، الضعف، الفرص، التهديدات)
        2. Market Fit in Egypt (حجم السوق واحتياجاته)
        3. Potential Competitors (المنافسين المباشرين وغير المباشرين)
        4. Recommendation (الخلاصة: هل تستحق ولا لأ، وما هي الخطوة التالية الخطوة العملية؟)`,
    });

    const resultText = response.text || '';

    // The structured plan did not survive parsing. Say so instead of letting the
    // prose read like the structured result: the prose has no basis labels and no
    // verification list, and a founder should not have to notice that themselves.
    return NextResponse.json({
      result: resultText,
      plan: null,
      degraded: 'plan_not_structured',
      grounded: grounding.ok,
      sources: planSources,
      stageGate,
      // Diagnostic only, never rendered: which step of the structured path failed.
      degradedReason: guestFailReason || undefined,
    });
  } catch (error) {
    const { logger } = await import('@/src/lib/logger');
    logger.error({ err: error }, '[ideas/analyze] error');
    return NextResponse.json(
      { error: 'Failed to analyze idea' },
      { status: 500 }
    );
  }
}

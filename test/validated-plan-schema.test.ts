import { describe, it, expect } from 'vitest';
import { PLAN_JSON_SCHEMA, parseValidatedPlan } from '@/src/lib/plan/validated-plan';

/**
 * The signed-in plan path asks Gemini for the full plan as structured output.
 * Two live runs out of two came back unparseable while the prompt alone asked
 * for the shape, so the schema is now what holds the model to it.
 *
 * These tests pin the contract between the schema and the parser: an answer
 * containing exactly the keys the schema requires must parse. If a field is
 * added to the zod schema and not to the JSON schema, the model is allowed to
 * omit it and every signed-in plan falls to prose again — the failure this
 * change fixes.
 */
const requiredKeys = PLAN_JSON_SCHEMA.required as string[];

/** The smallest answer the schema permits: required keys only, no toVerify, no costEgp. */
function minimalAnswer(): Record<string, unknown> {
  const point = { text: 'نقطة', basis: 'assumption' };
  const answer: Record<string, unknown> = {
    idea: 'توصيل أدوية من الصيدليات في القاهرة',
    verdict: 'refine',
    verdictReason: 'الطلب موجود لكن الترخيص والتوصيل هما العائقان.',
    swot: {
      strengths: [point],
      weaknesses: [point],
      opportunities: [point],
      threats: [point],
    },
    targetCustomer: 'سكان القاهرة الذين يشترون أدوية شهرية',
    competitors: [{ name: 'صيدلية أونلاين', note: 'توصيل محدود', basis: 'needs_check' }],
    risks: [point],
    nextSteps: [{ action: 'مقابلة عشرة صيدليات', days: 14 }],
  };
  return Object.fromEntries(requiredKeys.map((k) => [k, answer[k]]));
}

describe('validated plan: schema and parser agree', () => {
  it('parses an answer with only the keys the JSON schema requires', () => {
    const parsed = parseValidatedPlan(JSON.stringify(minimalAnswer()));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.plan.verdict).toBe('refine');
      // Defaults fill the optional fields, so downstream surfaces stay unchanged.
      expect(parsed.plan.toVerify).toEqual([]);
      expect(parsed.plan.nextSteps[0]!.costEgp).toBeNull();
    }
  });

  it('rejects the shape a prose-only prompt produced', () => {
    // `days` as a string is what the unconstrained model returned: it parses as
    // JSON and fails the schema, which is why plan came back null.
    const broken = minimalAnswer();
    broken.nextSteps = [{ action: 'مقابلة عشرة صيدليات', days: '14' }];
    const parsed = parseValidatedPlan(JSON.stringify(broken));
    expect(parsed.ok).toBe(false);
  });

  it('tolerates a code fence around the object', () => {
    const parsed = parseValidatedPlan('```json\n' + JSON.stringify(minimalAnswer()) + '\n```');
    expect(parsed.ok).toBe(true);
  });
});

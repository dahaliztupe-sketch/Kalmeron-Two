/**
 * Validated-plan: the structured result of the flagship journey
 * (idea -> chat -> validated plan). The model is asked for JSON matching
 * this schema; parseValidatedPlan() tolerates code fences and extra prose,
 * and rejects anything that does not match instead of guessing.
 *
 * Honesty rule: every claim carries a `basis` so the UI can show whether it
 * is a model assumption or came from a user-supplied fact.
 */
import { verificationLinks, verificationMarkdown } from './verification-links';
import { z } from "zod";

export const Basis = z.enum(["assumption", "user_fact", "needs_check"]);

const Point = z.object({
  text: z.string().min(1).max(400),
  basis: Basis.default("assumption"),
});

export const ValidatedPlanSchema = z.object({
  idea: z.string().min(1).max(500),
  verdict: z.enum(["proceed", "refine", "stop"]),
  verdictReason: z.string().min(1).max(600),
  swot: z.object({
    strengths: z.array(Point).max(6),
    weaknesses: z.array(Point).max(6),
    opportunities: z.array(Point).max(6),
    threats: z.array(Point).max(6),
  }),
  // Empty is allowed: the compact shape (guests) has no customer field, and
  // compactToPlan() maps it to "". Requiring a character here made every guest
  // plan fail this schema on the server, which broke /api/company/role with a
  // 400 the moment a guest clicked a role.
  targetCustomer: z.string().max(400),
  competitors: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        note: z.string().max(300),
        // A competitor named from model memory is unverified until the founder checks it.
        basis: Basis.default("needs_check"),
      }),
    )
    .max(8),
  risks: z.array(Point).max(8),
  /** What the founder must check on their own before spending money (no sources were searched). */
  toVerify: z.array(z.string().min(1).max(300)).max(8).default([]),
  nextSteps: z
    .array(
      z.object({
        action: z.string().min(1).max(300),
        costEgp: z.number().min(0).max(1_000_000).nullable().default(null),
        days: z.number().int().min(1).max(365),
      }),
    )
    .min(1)
    .max(7),
});

export type ValidatedPlan = z.infer<typeof ValidatedPlanSchema>;

/**
 * Compact plan: the same honesty rules, fewer and shorter fields.
 *
 * The full schema asks one JSON object for four SWOT lists, competitors, risks,
 * a customer description and a step list. A small model sometimes fails to close
 * it twice in a row, and the route then drops to prose. Guests get this smaller
 * shape instead: the fields that carry the decision and the checks, nothing else.
 * The result is mapped into a ValidatedPlan so every surface downstream is
 * unchanged.
 */
export const CompactPlanSchema = z.object({
  verdict: z.enum(["proceed", "refine", "stop"]),
  verdictReason: z.string().min(1).max(400),
  risks: z.array(Point).min(1).max(3),
  toVerify: z.array(z.string().min(1).max(200)).min(1).max(3),
  nextSteps: z
    .array(
      z.object({
        action: z.string().min(1).max(200),
        days: z.number().int().min(1).max(365),
      }),
    )
    .min(1)
    .max(3),
});

export type CompactPlan = z.infer<typeof CompactPlanSchema>;

/**
 * The full plan as a JSON Schema, handed to Gemini as structured output.
 *
 * The guest path needed this and got it; the signed-in path never did, so it
 * asked a model to emit four SWOT lists, competitors, a customer description and
 * a step list in one object from a prose prompt alone. Two live runs out of two
 * came back unparseable and the route fell to prose with plan=null. The schema
 * constrains the tokens, so "return only JSON in this shape" stops being
 * something the model has to remember.
 *
 * Only the keys the parser requires are marked required. `toVerify` and
 * `costEgp` keep their defaults in the zod schema, so leaving them out of the
 * model's output stays valid.
 */
export const PLAN_JSON_SCHEMA = {
  type: 'object',
  properties: {
    idea: { type: 'string' },
    verdict: { type: 'string', enum: ['proceed', 'refine', 'stop'] },
    verdictReason: { type: 'string' },
    swot: {
      type: 'object',
      properties: {
        strengths: { type: 'array', items: {
          type: 'object',
          properties: {
            text: { type: 'string' },
            basis: { type: 'string', enum: ['assumption', 'user_fact', 'needs_check'] },
          },
          required: ['text', 'basis'],
        } },
        weaknesses: { type: 'array', items: {
          type: 'object',
          properties: {
            text: { type: 'string' },
            basis: { type: 'string', enum: ['assumption', 'user_fact', 'needs_check'] },
          },
          required: ['text', 'basis'],
        } },
        opportunities: { type: 'array', items: {
          type: 'object',
          properties: {
            text: { type: 'string' },
            basis: { type: 'string', enum: ['assumption', 'user_fact', 'needs_check'] },
          },
          required: ['text', 'basis'],
        } },
        threats: { type: 'array', items: {
          type: 'object',
          properties: {
            text: { type: 'string' },
            basis: { type: 'string', enum: ['assumption', 'user_fact', 'needs_check'] },
          },
          required: ['text', 'basis'],
        } },
      },
      required: ['strengths', 'weaknesses', 'opportunities', 'threats'],
    },
    targetCustomer: { type: 'string' },
    competitors: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          note: { type: 'string' },
          basis: { type: 'string', enum: ['assumption', 'user_fact', 'needs_check'] },
        },
        required: ['name', 'note', 'basis'],
      },
    },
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
    nextSteps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          action: { type: 'string' },
          costEgp: { type: 'number' },
          days: { type: 'integer' },
        },
        required: ['action', 'days'],
      },
    },
  },
  required: ['idea', 'verdict', 'verdictReason', 'swot', 'targetCustomer', 'competitors', 'risks', 'nextSteps'],
};

/** Map the compact shape into the full plan the rest of the app expects. */
export function compactToPlan(compact: CompactPlan, idea: string): ValidatedPlan {
  return {
    idea: idea.slice(0, 500),
    verdict: compact.verdict,
    verdictReason: compact.verdictReason,
    swot: { strengths: [], weaknesses: [], opportunities: [], threats: [] },
    targetCustomer: '',
    competitors: [],
    risks: compact.risks,
    toVerify: compact.toVerify,
    nextSteps: compact.nextSteps.map((s) => ({ action: s.action, days: s.days, costEgp: null })),
  };
}


/** Extract the first JSON object from model text (handles ```json fences). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("no_json_object");
  return JSON.parse(candidate.slice(start, end + 1));
}

export type ParseResult =
  | { ok: true; plan: ValidatedPlan }
  | { ok: false; error: string };

export function parseValidatedPlan(text: string): ParseResult {
  try {
    const parsed = ValidatedPlanSchema.safeParse(extractJson(text));
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "schema_mismatch" };
    }
    return { ok: true, plan: parsed.data };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "parse_error" };
  }
}

const VERDICT_AR = { proceed: "مضي", refine: "تحسين قبل البدء", stop: "إيقاف" } as const;
const BASIS_AR = { assumption: "افتراض", user_fact: "معلومة منك", needs_check: "يحتاج تحقق" } as const;

/** Render the plan as Arabic markdown for chat and export. */
export function planToMarkdown(plan: ValidatedPlan): string {
  const list = (pts: { text: string; basis: keyof typeof BASIS_AR }[]) =>
    pts.map((p) => `- ${p.text} (${BASIS_AR[p.basis]})`).join("\n");
  // Sections the short (guest) plan did not produce are left out. Printing
  // "none" under strengths or competitors reads as a finding, not as a gap.
  const section = (title: string, body: string) => (body.trim() ? `### ${title}\n${body}` : "");
  const compact =
    plan.swot.strengths.length + plan.swot.weaknesses.length + plan.swot.opportunities.length + plan.swot.threats.length === 0 &&
    plan.competitors.length === 0 &&
    !plan.targetCustomer.trim();
  return [
    `## الحكم: ${VERDICT_AR[plan.verdict]}`,
    plan.verdictReason,
    compact ? "_نسخة مختصرة: الحكم والمخاطر والتحقق والخطوات. تفاصيل العميل والمنافسين في النسخة الكاملة بعد تسجيل الدخول._" : "",
    section("العميل المستهدف", plan.targetCustomer),
    section("نقاط القوة", list(plan.swot.strengths)),
    section("نقاط الضعف", list(plan.swot.weaknesses)),
    section("الفرص", list(plan.swot.opportunities)),
    section("التهديدات", list(plan.swot.threats)),
    section(
      "المنافسون",
      plan.competitors.map((c) => `- ${c.name}: ${c.note} (${BASIS_AR[c.basis]})`).join("\n"),
    ),
    section("المخاطر", list(plan.risks)),
    plan.toVerify.length
      ? `### تحقق منها قبل أي إنفاق\n${verificationMarkdown(verificationLinks(plan.toVerify))}`
      : "",
    `### الخطوات التالية\n${plan.nextSteps
      .map((s, i) => `${i + 1}. ${s.action} (${s.days} يوم${s.costEgp === null ? "" : `، ${s.costEgp} جنيه`})`)
      .join("\n")}`,
    `_هذه نتيجة تحليل آلي مبني على وصفك وافتراضات النموذج، وليست دراسة سوق موثّقة._`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

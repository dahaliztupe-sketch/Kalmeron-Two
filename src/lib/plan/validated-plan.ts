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
import { normalizeArabicDeep } from './arabic-normalize';
import { z } from "zod";

export const Basis = z.enum(["assumption", "user_fact", "needs_check"]);

const Point = z.object({
  text: z.string().min(1).max(400),
  basis: Basis.default("assumption"),
});

/**
 * Criterion scores (0-100) the model assigns; the verdict label is then
 * DERIVED from the weighted total by fixed thresholds, not taken from the
 * model's own label. The 2026-12-22 quality run returned "refine" for all
 * ten sample ideas: a label the model picks freely collapses to the safe
 * middle, while scores force it to differentiate demand from feasibility.
 */
export const PlanScores = z.object({
  demand: z.number().min(0).max(100),
  feasibility: z.number().min(0).max(100),
  differentiation: z.number().min(0).max(100),
  economics: z.number().min(0).max(100),
  riskControl: z.number().min(0).max(100),
});
export type PlanScores = z.infer<typeof PlanScores>;

export const SCORE_WEIGHTS: Record<keyof PlanScores, number> = {
  demand: 0.3, feasibility: 0.25, differentiation: 0.15, economics: 0.2, riskControl: 0.1,
};
export const SCORE_LABELS_AR: Record<keyof PlanScores, string> = {
  demand: "وضوح الطلب", feasibility: "قابلية التنفيذ بموارد فرد",
  differentiation: "التميّز عن البدائل", economics: "الاقتصاديات", riskControl: "إمكانية ضبط المخاطر",
};

export function weightedScore(scores: PlanScores): number {
  return Math.round(Object.entries(SCORE_WEIGHTS).reduce((sum,[k,w])=>sum+scores[k as keyof PlanScores]*w,0));
}
/** Fixed thresholds: >=68 proceed, 45-67 refine, <45 stop. */
export function verdictFromScores(scores: PlanScores): "proceed"|"refine"|"stop" {
  const total = weightedScore(scores);
  return total >= 68 ? "proceed" : total >= 45 ? "refine" : "stop";
}

/** Egyptian money ranges, always labelled estimates to verify, never facts. */
export const Estimate = z.object({
  label: z.string().min(1).max(160),
  lowEgp: z.number().min(0).max(10_000_000),
  highEgp: z.number().min(0).max(10_000_000),
  note: z.string().max(240).default(""),
});
export type Estimate = z.infer<typeof Estimate>;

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
  scores: PlanScores.optional(),
  estimates: z.array(Estimate).max(4).optional(),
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
  scores: PlanScores.optional(),
  estimates: z.array(Estimate).max(3).default([]),
  nextSteps: z
    .array(
      z.object({
        action: z.string().min(1).max(200),
        costEgp: z.number().min(0).max(1_000_000).nullable().default(null),
        days: z.number().int().min(1).max(365),
      }),
    )
    .min(1)
    .max(3),
});

export type CompactPlan = z.infer<typeof CompactPlanSchema>;

/** Map the compact shape into the full plan the rest of the app expects. */
export function compactToPlan(rawCompact: z.input<typeof CompactPlanSchema>, idea: string): ValidatedPlan {
  const compact = normalizeArabicDeep(CompactPlanSchema.parse(rawCompact));
  return {
    idea: idea.slice(0, 500),
    // Scores decide the label when present; the model's own label is the fallback.
    verdict: compact.scores ? verdictFromScores(compact.scores) : compact.verdict,
    scores: compact.scores,
    estimates: compact.estimates,
    verdictReason: compact.verdictReason,
    swot: { strengths: [], weaknesses: [], opportunities: [], threats: [] },
    targetCustomer: '',
    competitors: [],
    risks: compact.risks,
    toVerify: compact.toVerify,
    nextSteps: compact.nextSteps.map((s) => ({ action: s.action, days: s.days, costEgp: s.costEgp })),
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
    const plan = normalizeArabicDeep(parsed.data);
    if (plan.scores) plan.verdict = verdictFromScores(plan.scores);
    return { ok: true, plan };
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
  const scoreLine = plan.scores
    ? `الدرجة الكلية ${weightedScore(plan.scores)}/100 — ` +
      (Object.keys(SCORE_LABELS_AR) as (keyof PlanScores)[])
        .map((k) => `${SCORE_LABELS_AR[k]} ${Math.round(plan.scores![k])}`)
        .join("، ") +
      ". الحكم مشتق من الدرجات بعتبات ثابتة (68+ مضي، 45-67 تحسين، أقل من 45 إيقاف)."
    : "";
  const estimatesSection = (plan.estimates ?? []).length
    ? `### تقديرات مصرية (نطاقات تقريبية تحتاج تحقق من السوق، ليست أسعارًا موثقة)\n` +
      (plan.estimates ?? []).map((e) => `- ${e.label}: ${e.lowEgp.toLocaleString("ar-EG")}–${e.highEgp.toLocaleString("ar-EG")} جنيه${e.note ? ` (${e.note})` : ""}`).join("\n")
    : "";
  return [
    `## الحكم: ${VERDICT_AR[plan.verdict]}`,
    scoreLine,
    plan.verdictReason,
    estimatesSection,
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

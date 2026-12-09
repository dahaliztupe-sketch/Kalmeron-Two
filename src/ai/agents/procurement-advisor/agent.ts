/**
 * Procurement Advisor — مستشار المشتريات
 *
 * The model is not trusted with the arithmetic. `compareQuotes` is a pure
 * function: it decides the order, flags what an offer leaves out, and says when
 * a comparison is impossible. The model only writes the negotiation sheet from
 * that table. A wrong total is the failure this split prevents, because a
 * founder who buys on a wrong total loses money, not just face.
 */

import { MODELS } from '@/src/lib/gemini';
import { instrumentAgent } from '@/src/lib/observability/agent-instrumentation';
import { getCurrentLearnedSkillsAddon } from '@/src/lib/learning/context';
import { PROCUREMENT_ADVISOR_PROMPT } from './prompt';
import { governedFor } from '@/src/lib/llm/governed';

const gov = governedFor('procurement-advisor');

export interface Quote {
  vendor: string;
  /** The total the vendor quoted, in EGP, for the scope described. */
  priceEgp: number;
  /** Undefined means the offer never said. That is a finding, not a zero. */
  includesVat?: boolean;
  leadTimeDays?: number;
  notes?: string;
}

export interface QuoteRow {
  vendor: string;
  priceEgp: number;
  leadTimeDays: number | null;
  flags: string[];
}

export interface QuoteComparison {
  rows: QuoteRow[];
  cheapestVendor: string | null;
  /** 'no-budget' means no budget was given, so no verdict is possible. */
  budgetStatus: 'within' | 'over' | 'no-budget';
  warnings: string[];
}

export const FLAG_VAT_NOT_STATED = 'vat-not-stated';
export const FLAG_NO_LEAD_TIME = 'lead-time-not-stated';
export const FLAG_LONG_LEAD_TIME = 'lead-time-over-30-days';
export const FLAG_OVER_BUDGET = 'over-budget';

/**
 * Compares quotes without inventing anything.
 *
 * No VAT rate is applied: the Egyptian rate is a fact the founder should
 * confirm, so an offer that does not say is flagged instead of adjusted.
 */
export function compareQuotes(
  quotes: Quote[],
  opts: { budgetEgp?: number } = {},
): QuoteComparison {
  const warnings: string[] = [];

  if (quotes.length === 0) {
    return { rows: [], cheapestVendor: null, budgetStatus: 'no-budget', warnings: ['لا توجد عروض لمقارنتها.'] };
  }
  if (quotes.length === 1) {
    warnings.push('عرض واحد فقط: لا يمكن المقارنة، والمفاوض ليس لديه بديل.');
  }

  const seen = new Set<string>();
  for (const q of quotes) {
    const key = q.vendor.trim().toLowerCase();
    if (seen.has(key)) warnings.push(`المورد "${q.vendor}" مكرّر في القائمة.`);
    seen.add(key);
  }

  const rows: QuoteRow[] = quotes.map((q) => {
    const flags: string[] = [];
    if (q.priceEgp <= 0) warnings.push(`سعر "${q.vendor}" غير صالح (${q.priceEgp}).`);
    if (q.includesVat !== true) flags.push(FLAG_VAT_NOT_STATED);
    if (q.leadTimeDays === undefined) flags.push(FLAG_NO_LEAD_TIME);
    else if (q.leadTimeDays > 30) flags.push(FLAG_LONG_LEAD_TIME);
    if (opts.budgetEgp !== undefined && q.priceEgp > opts.budgetEgp) flags.push(FLAG_OVER_BUDGET);
    return {
      vendor: q.vendor,
      priceEgp: q.priceEgp,
      leadTimeDays: q.leadTimeDays ?? null,
      flags,
    };
  });

  const valid = rows.filter((r) => r.priceEgp > 0);
  const cheapest = valid.length
    ? valid.reduce((a, b) => (b.priceEgp < a.priceEgp ? b : a))
    : null;

  const budgetStatus: QuoteComparison['budgetStatus'] =
    opts.budgetEgp === undefined ? 'no-budget' : cheapest && cheapest.priceEgp > opts.budgetEgp ? 'over' : 'within';

  return { rows, cheapestVendor: cheapest?.vendor ?? null, budgetStatus, warnings };
}

export interface ProcurementInput {
  item: string;
  quotes: Quote[];
  budgetEgp?: number;
  mustHaves?: string[];
}

export async function procurementAdvisorAction(input: ProcurementInput): Promise<string> {
  return instrumentAgent(
    'procurement_advisor',
    async () => {
      const learnedAddon = getCurrentLearnedSkillsAddon();
      const base = PROCUREMENT_ADVISOR_PROMPT;
      const system = learnedAddon ? `${base}\n\n${learnedAddon}` : base;

      const comparison = compareQuotes(input.quotes, { budgetEgp: input.budgetEgp });
      const table = comparison.rows
        .map(
          (r) =>
            `- ${r.vendor}: ${r.priceEgp} ج.م | مدة التوريد: ${r.leadTimeDays ?? 'غير مذكورة'} | ملاحظات: ${r.flags.join(', ') || 'لا شيء'}`,
        )
        .join('\n');

      const prompt = `البند المطلوب شراؤه: ${input.item}
${input.mustHaves?.length ? `شروط لا تتنازل عنها: ${input.mustHaves.join(' | ')}` : 'لم يحدد المؤسس شروطًا إلزامية.'}
${input.budgetEgp !== undefined ? `الميزانية: ${input.budgetEgp} ج.م` : 'لم تُذكر ميزانية.'}

العروض كما كتبها المؤسس (لا تضف عرضًا ولا سعرًا):
${table}

نتيجة الحساب الآلي:
- الأرخص: ${comparison.cheapestVendor ?? 'لا يوجد عرض صالح'}
- مقابل الميزانية: ${comparison.budgetStatus}
${comparison.warnings.length ? `- تحذيرات: ${comparison.warnings.join(' | ')}` : ''}

اكتب الآن: جدول المقارنة، أكبر ثلاث فجوات في العروض، ورقة تفاوض (ما أطلبه / الحجة / البديل)، وما يجب تأكيده كتابةً قبل الدفع.`;

      const { text } = await gov.generateText({ model: MODELS.PRO, system, prompt });
      return text;
    },
    { model: 'gemini-pro', input: { item: input.item, quotes: input.quotes.length }, toolsUsed: ['procurement.compare'] },
  );
}

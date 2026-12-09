
import { withModelCeiling } from '@/src/lib/llm/guarded';
import { MODELS } from '@/src/lib/gemini';
import { instrumentAgent } from '@/src/lib/observability/agent-instrumentation';
import { getCurrentLearnedSkillsAddon } from '@/src/lib/learning/context';
import { SALES_COACH_PROMPT } from './prompt';
import { z } from 'zod';
import { governedFor } from '@/src/lib/llm/governed';

const gov = governedFor('sales-coach');

export const SalesInputSchema = z.object({
  product: z.string().min(2).max(500),
  target: z.string().min(2).max(500),
  challenge: z.string().max(2000).optional(),
});

export async function salesCoachAction(product: string, target: string, challenge?: string): Promise<string> {
  SalesInputSchema.parse({ product, target, challenge });
  return instrumentAgent(
    'sales_coach',
    async () => {
      const baseSystem = SALES_COACH_PROMPT;
      const learnedAddon = getCurrentLearnedSkillsAddon();
      const system = learnedAddon ? `${baseSystem}\n\n${learnedAddon}` : baseSystem;
      const prompt = challenge
        ? `أبيع "${product}" لـ "${target}". التحدي الحالي: "${challenge}". ساعدني بخطة مبيعات تتجاوز هذا التحدي.`
        : `ساعدني في بناء استراتيجية مبيعات لـ "${product}" موجّهة لـ "${target}" في السوق المصري.`;
      const { text } = await withModelCeiling((abortSignal) => gov.generateText({ abortSignal, model: MODELS.FLASH, system, prompt }), { agent: 'sales-coach', timeoutMs: 20_000 });
      return text;
    },
    { model: 'gemini-flash', input: { product, target, challenge }, toolsUsed: ['sales.strategy'] }
  );
}

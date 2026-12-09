import { type ModelMessage } from 'ai';
import { withModelCeiling } from '@/src/lib/llm/guarded';
import { MODELS } from '@/src/lib/gemini';
import { PLAN_BUILDER_SYSTEM_PROMPT } from './prompt';
import { z } from 'zod';
import { instrumentAgent } from '@/src/lib/observability/agent-instrumentation';
import { governedFor } from '@/src/lib/llm/governed';

const gov = governedFor('plan-builder');

// 1. هيكل مخرجات خطة العمل
export const BusinessPlanSchema = z.object({
  executiveSummary: z.string(),
  problemStatement: z.string(),
  solution: z.string(),
  targetMarket: z.object({
    description: z.string(),
    size: z.string(),
    demographics: z.string(),
  }),
  businessModel: z.string(),
  marketingStrategy: z.string(),
  operationalStructure: z.string(),
  financialProjections: z.object({
    year1: z.object({ revenue: z.number(), expenses: z.number(), profit: z.number() }),
    year2: z.object({ revenue: z.number(), expenses: z.number(), profit: z.number() }),
    year3: z.object({ revenue: z.number(), expenses: z.number(), profit: z.number() }),
  }),
  pitchDeckOutline: z.array(z.object({
    slideNumber: z.number(),
    title: z.string(),
    content: z.string(),
  })),
});

export type BusinessPlan = z.infer<typeof BusinessPlanSchema>;

/**
 * High-Reasoning Business Plan Agent using Gemini 3.1 Pro.
 */
export async function buildBusinessPlanStream(projectInfo: string, conversationHistory: ModelMessage[]) {
  return instrumentAgent('plan_builder', async () => {
    const benchmarks = '';

    const prompt = `
المعلومات المتوفرة عن المشروع:
${projectInfo}

مقاييس مرجعية (Benchmarks) للسياق:
${benchmarks}

قم ببناء خطة عمل شاملة وفائقة الذكاء. استخدم قدراتك في الاستدلال (Reasoning) لتوليد أرقام وتوقعات مالية واقعية جداً للسوق المصري في 2026.
`;

    const messages: ModelMessage[] = [...conversationHistory, { role: 'user', content: prompt }];
    return gov.streamText({
      model: MODELS.FLASH,
      system: PLAN_BUILDER_SYSTEM_PROMPT,
      messages,
    });
  }, { model: 'gemini-pro', input: { projectInfo }, toolsUsed: ['rag.search', 'stream.text'] });
}

export async function generateStructuredPlan(projectInfo: string): Promise<BusinessPlan> {
  const { object } = await withModelCeiling((abortSignal) => gov.generateObject({ abortSignal,
    model: MODELS.FLASH,
    system: PLAN_BUILDER_SYSTEM_PROMPT,
    prompt: `قم بإنشاء خطة عمل منظمة لهذا المشروع: ${projectInfo}`,
    schema: BusinessPlanSchema,
  }), { agent: 'plan-builder', timeoutMs: 20_000 });

  return object;
}

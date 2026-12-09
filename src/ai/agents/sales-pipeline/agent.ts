/**
 * Sales Pipeline Analyst — محلّل خط المبيعات
 * Department: المبيعات | Reports to: CMO/VP Sales
 */

import { MODELS } from '@/src/lib/gemini';
import { instrumentAgent } from '@/src/lib/observability/agent-instrumentation';
import { getCurrentLearnedSkillsAddon } from '@/src/lib/learning/context';
import { SALES_PIPELINE_PROMPT } from './prompt';
import { governedFor } from '@/src/lib/llm/governed';

const gov = governedFor('sales-pipeline');
const SYSTEM_PROMPT = SALES_PIPELINE_PROMPT;


export async function salesPipelineAction(input: {
  pipelineData: Array<{
    dealName: string;
    stage: string;
    value: number;
    probability?: number;
    age?: number;
    nextAction?: string;
  }>;
  monthlyTarget?: number;
  context?: string;
}) {
  return instrumentAgent('sales_pipeline', async () => {
    const learnedAddon = getCurrentLearnedSkillsAddon();
    const systemPrompt = learnedAddon ? `${SYSTEM_PROMPT}\n\n${learnedAddon}` : SYSTEM_PROMPT;

    const totalValue = input.pipelineData.reduce((sum, d) => sum + d.value, 0);
    const weightedValue = input.pipelineData.reduce((sum, d) => sum + d.value * (d.probability || 50) / 100, 0);

    const { text } = await gov.generateText({
      model: MODELS.FLASH,
      system: systemPrompt,
      prompt: `حلّل Pipeline المبيعات التالي:
الصفقات: ${JSON.stringify(input.pipelineData, null, 2)}
إجمالي قيمة Pipeline: ${totalValue.toLocaleString('ar-EG')} جنيه
القيمة الموزونة المتوقعة: ${weightedValue.toLocaleString('ar-EG')} جنيه
الهدف الشهري: ${input.monthlyTarget ? input.monthlyTarget.toLocaleString('ar-EG') + ' جنيه' : 'غير محدد'}
${input.context ? 'سياق إضافي: ' + input.context : ''}`,
    });

    return {
      analysis: text,
      totalPipelineValue: totalValue,
      weightedForecast: weightedValue,
      agentId: 'sales-pipeline',
    };
  }, { model: 'gemini-flash', input, toolsUsed: ['sales.pipeline'] });
}

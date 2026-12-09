
import { withModelCeiling } from '@/src/lib/llm/guarded';
import { MODELS } from '@/src/lib/gemini';
import { CMO_SYSTEM_PROMPT } from './prompt';
import { instrumentAgent } from '@/src/lib/observability/agent-instrumentation';
import { getCurrentLearnedSkillsAddon } from '@/src/lib/learning/context';
import { z } from 'zod';
import { governedFor } from '@/src/lib/llm/governed';

const gov = governedFor('cmo');

export const CMOInputSchema = z.object({
  message: z.string().min(1).max(5000),
  industry: z.string().max(200).optional(),
  targetAudience: z.string().max(300).optional(),
  budget: z.string().max(100).optional(),
  currentStage: z.enum(['idea', 'launch', 'growth', 'scale']).optional(),
});

export type CMOInput = z.infer<typeof CMOInputSchema>;

export async function cmoAgentAction(input: CMOInput): Promise<string> {
  CMOInputSchema.parse(input);
  return instrumentAgent(
    'cmo_agent',
    async () => {
      const learnedAddon = getCurrentLearnedSkillsAddon();
      const systemPrompt = learnedAddon
        ? `${CMO_SYSTEM_PROMPT}\n\n${learnedAddon}`
        : CMO_SYSTEM_PROMPT;

      const { text } = await withModelCeiling((abortSignal) => gov.generateText({ abortSignal,
        model: MODELS.FLASH,
        system: systemPrompt,
        prompt: `القطاع: ${input.industry || 'غير محدد'}
الجمهور المستهدف: ${input.targetAudience || 'غير محدد'}
الميزانية التقريبية: ${input.budget || 'غير محددة'}
مرحلة الشركة: ${input.currentStage || 'غير محددة'}
الطلب: ${input.message}

قدّم استراتيجية تسويقية عملية تشمل:
1. تحليل الجمهور وتقسيمه
2. القنوات التسويقية الموصى بها مع أولوياتها
3. الرسالة التسويقية الجوهرية (Core Message)
4. مؤشرات قياس النجاح (KPIs)
5. خارطة طريق لأول 90 يوماً`,
      }), { agent: 'cmo', timeoutMs: 20_000 });

      return text;
    },
    { model: 'gemini-flash', input, toolsUsed: ['cmo.strategy', 'cmo.brand'] }
  );
}

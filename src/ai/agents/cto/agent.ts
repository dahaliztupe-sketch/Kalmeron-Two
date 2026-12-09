import { stepCountIs } from 'ai';
import { withModelCeiling } from '@/src/lib/llm/guarded';
import { safeMcpTools } from '@/src/lib/mcp/ai-sdk';
import { mcpToolNote } from '@/src/lib/mcp/tool-note';
import { MODELS } from '@/src/lib/gemini';
import { CTO_SYSTEM_PROMPT } from './prompt';
import { instrumentAgent } from '@/src/lib/observability/agent-instrumentation';
import { getCurrentLearnedSkillsAddon } from '@/src/lib/learning/context';
import { z } from 'zod';
import { governedFor } from '@/src/lib/llm/governed';

const gov = governedFor('cto');

export const CTOInputSchema = z.object({
  message: z.string().min(1).max(5000),
  currentTechStack: z.string().max(500).optional(),
  teamSize: z.number().int().positive().max(10000).optional(),
  stage: z.enum(['mvp', 'launch', 'growth', 'scale']).optional(),
  budget: z.string().max(100).optional(),
});

export type CTOInput = z.infer<typeof CTOInputSchema>;

export async function ctoAgentAction(input: CTOInput): Promise<string> {
  CTOInputSchema.parse(input);
  return instrumentAgent(
    'cto_agent',
    async () => {
      const learnedAddon = getCurrentLearnedSkillsAddon();
      const systemPrompt = learnedAddon
        ? `${CTO_SYSTEM_PROMPT}\n\n${learnedAddon}`
        : CTO_SYSTEM_PROMPT;

      // GitHub is the one MCP server wired for this agent. When its token is
      // missing the list is empty and the answer is written from the prompt
      // alone, exactly as before this existed.
      const { tools } = await safeMcpTools('cto_agent');
      const toolNote = mcpToolNote(tools);

      const { text } = await withModelCeiling((abortSignal) => gov.generateText({ abortSignal,
        model: MODELS.FLASH,
        system: `${systemPrompt}${toolNote}`,
        prompt: `Stack الحالي: ${input.currentTechStack || 'غير محدد'}
حجم الفريق التقني: ${input.teamSize || 'غير محدد'}
مرحلة المنتج: ${input.stage || 'غير محددة'}
الميزانية: ${input.budget || 'غير محددة'}
الطلب التقني: ${input.message}

قدّم توجيهاً تقنياً شاملاً يتضمن:
1. تقييم الوضع التقني الحالي
2. التوصية التقنية مع التبرير
3. المقايضات (Trade-offs) والمخاطر
4. خارطة تقنية للتنفيذ
5. مؤشرات النجاح التقني`,
        ...(Object.keys(tools).length ? { tools, stopWhen: stepCountIs(3) } : {}),
      }), { agent: 'cto', timeoutMs: 20_000 });

      return text;
    },
    { model: 'gemini-flash', input, toolsUsed: ['cto.assess', 'cto.recommend'] }
  );
}

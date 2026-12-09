
import { MODELS } from '@/src/lib/gemini';
import { instrumentAgent } from '@/src/lib/observability/agent-instrumentation';
import { getCurrentLearnedSkillsAddon } from '@/src/lib/learning/context';
import { INSIGHTS_ANALYZER_PROMPT } from './prompt';
import { governedFor } from '@/src/lib/llm/governed';

const gov = governedFor('insights-analyzer');

export async function analyzeInterviewResults(ideaDescription: string, results: unknown[]) {
  return instrumentAgent(
    'insights_analyzer',
    async () => {
      const baseSystem = INSIGHTS_ANALYZER_PROMPT;
      const learnedAddon = getCurrentLearnedSkillsAddon();
      const { text } = await gov.generateText({
        model: MODELS.PRO,
        system: learnedAddon ? `${baseSystem}\n\n${learnedAddon}` : baseSystem,
        prompt: `فكرة المنتج: "${ideaDescription}"
    ردود الشخصيات الافتراضية: ${JSON.stringify(results)}
    
    قم بتقديم تحليل مفصل يتضمن:
    1. ملخص الانطباعات العامة.
    2. قائمة الاعتراضات المتكررة.
    3. ما الذي أعجب الشخصيات أكثر.
    4. 3-5 توصيات ملموسة لتحسين الفكرة.`,
      });

      return text;
    },
    { model: 'gemini-pro', input: { ideaDescription, resultsCount: results?.length }, toolsUsed: ['generate.text'] }
  );
}

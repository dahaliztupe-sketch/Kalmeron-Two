
import { withModelCeiling } from '@/src/lib/llm/guarded';
import { MODELS } from '@/src/lib/gemini';
import { instrumentAgent } from '@/src/lib/observability/agent-instrumentation';
import { getCurrentLearnedSkillsAddon } from '@/src/lib/learning/context';
import { COMPETITOR_INTEL_PROMPT } from './prompt';
import { governedFor } from '@/src/lib/llm/governed';

const gov = governedFor('competitor-intel');

export async function competitorIntelAction(industry: string, companyName?: string) {
  return instrumentAgent(
    'competitor_intel',
    async () => {
      const baseSystem = COMPETITOR_INTEL_PROMPT;
      const learnedAddon = getCurrentLearnedSkillsAddon();
      const system = learnedAddon ? `${baseSystem}\n\n${learnedAddon}` : baseSystem;
      const prompt = companyName
        ? `حلل المنافسين في قطاع "${industry}" بالتفصيل، مع التركيز على كيفية تميز شركة "${companyName}" عنهم.`
        : `حلل المنافسين في قطاع "${industry}" وحدد أبرز الفجوات والفرص المتاحة لشركة ناشئة جديدة.`;
      const { text } = await withModelCeiling((abortSignal) => gov.generateText({ abortSignal, model: MODELS.FLASH, system, prompt }), { agent: 'competitor-intel', timeoutMs: 20_000 });
      return text;
    },
    { model: 'gemini-pro', input: { industry, companyName }, toolsUsed: ['competitor.analysis'] }
  );
}

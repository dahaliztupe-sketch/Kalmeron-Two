import { generateText } from 'ai';
import { MODELS } from '@/src/lib/gemini';
import { CLO_SYSTEM_PROMPT } from './prompt';
import { instrumentAgent } from '@/src/lib/observability/agent-instrumentation';
import { getCurrentLearnedSkillsAddon } from '@/src/lib/learning/context';
import { buildCompliancePrompt, type ComplianceTaskId } from './compliance';

export interface CLOInput {
  message: string;
  companyType?: string;
  jurisdiction?: 'egypt' | 'uae' | 'ksa' | 'international';
  urgency?: 'low' | 'medium' | 'high';
  /** When set, the agent runs the structured compliance workflow the SEO page advertises. */
  task?: ComplianceTaskId;
}

export async function cloAgentAction(input: CLOInput): Promise<string> {
  return instrumentAgent(
    'clo_agent',
    async () => {
      const learnedAddon = getCurrentLearnedSkillsAddon();
      const systemPrompt = learnedAddon
        ? `${CLO_SYSTEM_PROMPT}\n\n${learnedAddon}`
        : CLO_SYSTEM_PROMPT;

      const compliancePrompt = input.task
        ? buildCompliancePrompt({ task: input.task, message: input.message, companyType: input.companyType, jurisdiction: input.jurisdiction })
        : null;

      const { text } = await generateText({
        model: MODELS.FLASH,
        system: systemPrompt,
        prompt:
          compliancePrompt ??
          `نوع الكيان القانوني: ${input.companyType || 'غير محدد'}
الاختصاص القانوني: ${input.jurisdiction || 'مصر'}
درجة الإلحاح: ${input.urgency || 'متوسطة'}
الاستفسار القانوني: ${input.message}

قدّم تحليلاً قانونياً استرشادياً يشمل:
1. الإطار القانوني المنطبق
2. المخاطر القانونية المحتملة
3. الخيارات المتاحة مرتبة حسب الأمان
4. الخطوات التالية الموصى بها
5. تنبيه: هذا التحليل استرشادي ويحتاج لمراجعة محامٍ مرخص`,
      });

      return text;
    },
    { model: 'gemini-flash', input, toolsUsed: ['clo.analyze', 'clo.compliance'] }
  );
}

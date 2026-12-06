/**
 * Financial Modeling Expert — خبير النمذجة المالية
 * Department: المالية | Reports to: CFO
 */
import { MODELS } from '@/src/lib/gemini';
import { safeGenerateText } from '@/src/lib/llm/gateway';
import { instrumentAgent } from '@/src/lib/observability/agent-instrumentation';
import { getCurrentLearnedSkillsAddon } from '@/src/lib/learning/context';
import { FINANCIAL_MODELING_PROMPT } from './prompt';
const SYSTEM_PROMPT = FINANCIAL_MODELING_PROMPT;


/**
 * Ceilings for this agent's single model call. Both sit inside the chat route's
 * 50s deadline, so a model that cannot answer fails with a real error the route
 * can refund, instead of holding the turn open until the deadline kills it.
 *
 * The call goes through the gateway (safeGenerateText) rather than the AI SDK's
 * generateText: that is what gives it a ceiling, an `llm_call` line, and the
 * same failure semantics as every other agent. Called directly, it had no
 * timeout at all and wrote no log line, which is why a hung call here was
 * invisible for two days.
 */
const FINANCIAL_ATTEMPT_TIMEOUT_MS = 15_000;
const FINANCIAL_CALL_BUDGET_MS = 18_000;

export async function financialModelingAction(input: {
  modelType: 'dcf' | 'unit-economics' | 'three-statement' | 'valuation' | 'scenario';
  businessData: Record<string, unknown>;
  horizon?: number;
  userId?: string;
}) {
  return instrumentAgent('financial_modeling', async () => {
    const learnedAddon = getCurrentLearnedSkillsAddon();
    const systemPrompt = learnedAddon ? `${SYSTEM_PROMPT}\n\n${learnedAddon}` : SYSTEM_PROMPT;

    const modelDescriptions: Record<string, string> = {
      'dcf': 'ابنِ نموذج DCF كامل مع تحليل الحساسية',
      'unit-economics': 'احسب وحلّل LTV وCAC وPayback Period والMagic Number',
      'three-statement': 'ربط P&L وBalance Sheet وCash Flow في نموذج متكامل',
      'valuation': 'حدد نطاق تقييم الشركة باستخدام DCF والمضاعفات',
      'scenario': 'ابنِ سيناريوهات متفائل/واقعي/متشائم مع تحليل الحساسية',
    };

    const { result } = await safeGenerateText(
      {
        model: MODELS.FLASH,
        system: systemPrompt,
        prompt: `اطلب بناء نموذج: ${modelDescriptions[input.modelType]}
أفق التوقع: ${input.horizon || 3} سنوات
بيانات الشركة: ${JSON.stringify(input.businessData, null, 2)}`,
        maxRetries: 0,
      },
      {
        agent: 'financial-modeling',
        userId: input.userId,
        timeoutMs: FINANCIAL_ATTEMPT_TIMEOUT_MS,
        budgetMs: FINANCIAL_CALL_BUDGET_MS,
      },
    );
    const text = typeof result.text === 'string' ? result.text : '';

    return { model: text, modelType: input.modelType, agentId: 'financial-modeling' };
  }, { model: 'gemini-pro', input, toolsUsed: ['finance.model'] });
}

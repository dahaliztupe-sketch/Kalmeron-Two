/**
 * QA Manager — مدير ضبط الجودة
 * Department: التقنية | Reports to: CTO
 */
import { stepCountIs } from 'ai';
import { MODELS } from '@/src/lib/gemini';
import { instrumentAgent } from '@/src/lib/observability/agent-instrumentation';
import { getCurrentLearnedSkillsAddon } from '@/src/lib/learning/context';
import { safeMcpTools } from '@/src/lib/mcp/ai-sdk';
import { mcpToolNote } from '@/src/lib/mcp/tool-note';
import { QA_MANAGER_PROMPT } from './prompt';
import { governedFor } from '@/src/lib/llm/governed';

const gov = governedFor('qa-manager');
const SYSTEM_PROMPT = QA_MANAGER_PROMPT;


export async function qaManagerAction(input: {
  task: 'write-test-plan' | 'create-test-cases' | 'bug-triage' | 'performance-test' | 'accessibility-check' | 'release-checklist';
  featureOrBug: string;
  acceptanceCriteria?: string[];
  bugDetails?: Record<string, unknown>;
  platform?: string;
}) {
  return instrumentAgent('qa_manager', async () => {
    const learnedAddon = getCurrentLearnedSkillsAddon();
    const systemPrompt = learnedAddon ? `${SYSTEM_PROMPT}\n\n${learnedAddon}` : SYSTEM_PROMPT;

    // GitHub read-only tools, scoped to this agent in src/lib/mcp/servers.ts.
    // Without a token the list is empty and the answer is written from the
    // prompt alone, exactly as before this existed.
    const { tools } = await safeMcpTools('qa_manager');

    const { text } = await gov.generateText({
      model: MODELS.FLASH,
      system: `${systemPrompt}${mcpToolNote(tools)}`,
      prompt: `المهمة: ${input.task}
الميزة/البج: ${input.featureOrBug}
معايير القبول: ${input.acceptanceCriteria?.join('\n') || 'غير محددة'}
تفاصيل البج: ${JSON.stringify(input.bugDetails || {}, null, 2)}
المنصة: ${input.platform || 'Web + Mobile'}`,
      ...(Object.keys(tools).length ? { tools, stopWhen: stepCountIs(3) } : {}),
    });

    return { output: text, agentId: 'qa-manager', task: input.task };
  }, { model: 'gemini-flash', input, toolsUsed: ['tech.qa'] });
}

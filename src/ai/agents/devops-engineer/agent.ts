/**
 * DevOps Engineer — مهندس DevOps
 * Department: التقنية | Reports to: CTO
 */
import { stepCountIs } from 'ai';
import { MODELS } from '@/src/lib/gemini';
import { instrumentAgent } from '@/src/lib/observability/agent-instrumentation';
import { getCurrentLearnedSkillsAddon } from '@/src/lib/learning/context';
import { safeMcpTools } from '@/src/lib/mcp/ai-sdk';
import { mcpToolNote } from '@/src/lib/mcp/tool-note';
import { DEVOPS_ENGINEER_PROMPT } from './prompt';
import { governedFor } from '@/src/lib/llm/governed';

const gov = governedFor('devops-engineer');
const SYSTEM_PROMPT = DEVOPS_ENGINEER_PROMPT;


export async function devopsEngineerAction(input: {
  task: 'design-cicd' | 'cloud-architecture' | 'cost-optimization' | 'monitoring-setup' | 'security-audit' | 'incident-response';
  stack?: string;
  currentInfrastructure?: Record<string, unknown>;
  budget?: string;
  problem?: string;
}) {
  return instrumentAgent('devops_engineer', async () => {
    const learnedAddon = getCurrentLearnedSkillsAddon();
    const systemPrompt = learnedAddon ? `${SYSTEM_PROMPT}\n\n${learnedAddon}` : SYSTEM_PROMPT;

    // GitHub read-only tools, scoped to this agent in src/lib/mcp/servers.ts.
    // Without a token the list is empty and the answer is written from the
    // prompt alone, exactly as before this existed.
    const { tools } = await safeMcpTools('devops_engineer');

    const { text } = await gov.generateText({
      model: MODELS.FLASH,
      system: `${systemPrompt}${mcpToolNote(tools)}`,
      prompt: `المهمة: ${input.task}
التقنيات المستخدمة: ${input.stack || 'غير محدد'}
الميزانية: ${input.budget || 'محدودة'}
المشكلة/الطلب: ${input.problem || 'انظر السياق'}
البنية الحالية: ${JSON.stringify(input.currentInfrastructure || {}, null, 2)}`,
      ...(Object.keys(tools).length ? { tools, stopWhen: stepCountIs(3) } : {}),
    });

    return { solution: text, agentId: 'devops-engineer', task: input.task };
  }, { model: 'gemini-flash', input, toolsUsed: ['tech.devops'] });
}

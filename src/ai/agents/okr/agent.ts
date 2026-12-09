/**
 * OKR Agent — توليد الأهداف الأسبوعية، تتبع التقدم، تقرير ذاتي.
 */
import { geminiModel } from '@/src/lib/model-ids';

import { google } from '@ai-sdk/google';
import { instrumentAgent } from '@/src/lib/observability/agent-instrumentation';
import { createOKR, listCurrentWeekOKRs, updateOKRProgress, getOKR, type KeyResult } from '@/src/lib/okr/okr-store';
import { OKR_PROMPT } from './prompt';
import { governedFor } from '@/src/lib/llm/governed';

const gov = governedFor('okr');

const DEPARTMENTS = ['marketing', 'sales', 'product', 'finance', 'hr', 'legal', 'operations', 'strategy'];

const MODEL = google(geminiModel('flash'));

export async function generateWeeklyGoals(userId: string) {
  return instrumentAgent('okr_agent', async () => {
    const context = 'لا توجد بيانات مشروع بعد.';

    const start = startOfWeek(new Date());
    const end = new Date(start); end.setDate(end.getDate() + 7);

    const created: unknown[] = [];
    for (const dept of DEPARTMENTS) {
      const { text } = await gov.generateText({
        model: MODEL,
        system: OKR_PROMPT,
        prompt: `أنت مدير قسم ${dept}. اقترح هدف أسبوعي واحد ذو 2-3 نتائج رئيسية قابلة للقياس بالأرقام.
سياق المشروع:
${context}

أعد JSON فقط بالشكل:
{"objective": "...", "keyResults": [{"description":"...","target":<number>,"current":0,"unit":"..."}]}`,
      });

      let parsed: unknown = null;
      try {
        const match = text.match(/\{[\s\S]*\}/);
        if (match) parsed = JSON.parse(match[0]);
      } catch { /* skip dept on parse fail */ }
      const parsedObj = parsed as { objective?: string; keyResults?: KeyResult[] };
      if (!parsedObj?.objective || !Array.isArray(parsedObj.keyResults)) continue;

      const okr = await createOKR({
        userId, period: 'weekly',
        startDate: start, endDate: end,
        department: dept,
        objective: parsedObj.objective,
        keyResults: parsedObj.keyResults,
        status: 'pending',
        agentId: `${dept}_orchestrator`,
      });
      created.push(okr);
    }
    return { count: created.length, okrs: created };
  }, { model: geminiModel('flash'), input: { userId }, toolsUsed: ['okr.generate'] });
}

export async function trackOKRProgress(okrId: string, krIndex: number, current: number) {
  return instrumentAgent('okr_agent', async () => {
    return await updateOKRProgress(okrId, krIndex, current);
  }, { model: 'n/a', input: { okrId, krIndex, current }, toolsUsed: ['okr.track'] });
}

export async function selfReport(userId: string, agentId: string) {
  return instrumentAgent('okr_agent', async () => {
    const okrs = await listCurrentWeekOKRs(userId);
    type OkrEntry = { agentId?: string; objective?: string; keyResults?: Array<{ description?: string; current?: number; target?: number; unit?: string }> };
    const mine = okrs.filter((o: unknown) => (o as OkrEntry).agentId === agentId);
    if (mine.length === 0) {
      return { agentId, summary: 'لا توجد أهداف هذا الأسبوع.', okrs: [] };
    }
    const lines = mine.map((o: unknown) => {
      const entry = o as OkrEntry;
      const krs = (entry.keyResults || []).map((k) =>
        `  • ${k.description}: ${k.current}/${k.target} ${k.unit}`).join('\n');
      return `الهدف: ${entry.objective}\n${krs}`;
    }).join('\n\n');
    return { agentId, summary: lines, okrs: mine };
  }, { model: 'n/a', input: { userId, agentId }, toolsUsed: ['okr.self_report'] });
}

// suppress unused import — kept for type reference
void getOKR;

function startOfWeek(d: Date) {
  const x = new Date(d);
  const day = x.getDay();
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - day);
  return x;
}

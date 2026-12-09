/**
 * Weekly Planning Loop — لكل قسم: استدعاء وكيله ليصوغ خطة أسبوعية لتحقيق هدفه،
 * ثم يبحث "المنسق العام" عن فرص تعاون ويسجل الخطة في Firestore.
 */
import { geminiModel } from '@/src/lib/model-ids';

import { google } from '@ai-sdk/google';
import { adminDb } from '@/src/lib/firebase-admin';
import { listCurrentWeekOKRs } from '@/src/lib/okr/okr-store';
import { instrumentAgent } from '@/src/lib/observability/agent-instrumentation';
import { publishEvent } from './event-mesh';
import { governedFor } from '@/src/lib/llm/governed';

const gov = governedFor('orchestrator');

const MODEL = google(geminiModel('flash'));

interface KeyResult {
  description: string;
  target: number | string;
  unit: string;
  current?: number;
}

interface PlanEntry {
  okrId: string;
  department: string;
  objective: string;
  plan: { steps?: unknown[] };
}

interface CoordinatorResult {
  collaborations?: unknown[];
}

export async function runWeeklyPlanning(userId: string) {
  return instrumentAgent('weekly_planner', async () => {
    const okrs = await listCurrentWeekOKRs(userId);
    if (!okrs.length) return { plans: [], collaborations: [], message: 'no_weekly_okrs' };

    const plans: PlanEntry[] = [];
    for (const okr of okrs) {
      const krList = (okr.keyResults as KeyResult[]).map((k) => `- ${k.description} (target: ${k.target} ${k.unit})`).join('\n');
      const { text } = await gov.generateText({
        model: MODEL,
        prompt: `أنت قائد قسم ${okr.department}. هدف الأسبوع: "${okr.objective}".\nالنتائج الرئيسية:\n${krList}\n
ضع خطة عمل أسبوعية مختصرة (5 خطوات بحد أقصى)، يشمل كل خطوة: نشاط، اليوم المتوقع، أداة/قسم آخر يلزم.
أعد JSON فقط: {"steps": [{"day":"الإثنين","activity":"...","needs":"..."}]}`,
      });
      let parsed: { steps?: unknown[] } = { steps: [] };
      try { parsed = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] || '{"steps":[]}') as { steps?: unknown[] }; } catch {}
      plans.push({ okrId: okr.id as string, department: okr.department as string, objective: okr.objective as string, plan: parsed });
    }

    // Coordinator pass: look for collaboration opportunities across plans
    const summary = plans.map((p) => `قسم ${p.department}: ${JSON.stringify(p.plan.steps)}`).join('\n');
    const { text: coordText } = await gov.generateText({
      model: MODEL,
      prompt: `أنت المنسق العام. خطط الأسبوع للأقسام:\n${summary}\n
حدد فرص التعاون بين الأقسام (مثال: التسويق يحتاج قائمة من المبيعات).
أعد JSON: {"collaborations": [{"from":"...","to":"...","handoff":"..."}]}`,
    });
    let coordinator: CoordinatorResult = { collaborations: [] };
    try { coordinator = JSON.parse(coordText.match(/\{[\s\S]*\}/)?.[0] || '{"collaborations":[]}') as CoordinatorResult; } catch {}

    const planDoc = {
      userId, plans, collaborations: coordinator.collaborations || [],
      createdAt: new Date(), period: weekKey(),
    };
    const ref = await adminDb.collection('weekly_plans').add(planDoc);
    await publishEvent({ topic: 'weekly_plan.created', userId, source: 'weekly_planner', payload: { planId: ref.id } });

    return { planId: ref.id, ...planDoc };
  }, { model: geminiModel('flash'), input: { userId }, toolsUsed: ['planner.coordinate'] });
}

function weekKey() {
  const d = new Date();
  const day = d.getDay();
  const start = new Date(d); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - day);
  return start.toISOString().slice(0, 10);
}

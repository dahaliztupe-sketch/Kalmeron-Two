/**
 * Weekly Review Loop — لكل قسم: تقرير الإنجاز مقابل الخطة،
 * ثم تحليل استراتيجي للدروس المستفادة، وتخزين التقرير + إرسال ملخص للمستخدم.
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
  target: number;
  unit: string;
  current?: number;
}

interface ReportEntry {
  okrId: string;
  department: string;
  summary: string;
}

export async function runWeeklyReview(userId: string) {
  return instrumentAgent('weekly_reviewer', async () => {
    const okrs = await listCurrentWeekOKRs(userId);
    if (!okrs.length) return { report: null, message: 'no_weekly_okrs' };

    const reports: ReportEntry[] = [];
    for (const okr of okrs) {
      const progress = (okr.keyResults as KeyResult[]).map((k) => {
        const pct = Math.round(((k.current || 0) / (k.target || 1)) * 100);
        return `- ${k.description}: ${k.current}/${k.target} ${k.unit} (${pct}%)`;
      }).join('\n');
      const { text } = await gov.generateText({
        model: MODEL,
        prompt: `أنت قائد قسم ${okr.department}. هدف الأسبوع: "${okr.objective}".
التقدم الفعلي:
${progress}
اكتب تقرير إنجاز مختصر (3-4 جمل) يشمل: ما تم، ما لم يُنجز، السبب، توصية للأسبوع القادم.`,
      });
      reports.push({ okrId: okr.id as string, department: okr.department as string, summary: text });
    }

    const { text: lessons } = await gov.generateText({
      model: MODEL,
      prompt: `أنت وكيل الاستراتيجية. تقارير الأقسام:\n${reports.map((r) => `[${r.department}] ${r.summary}`).join('\n\n')}\n
استخلص 3 دروس مستفادة و3 توصيات استراتيجية للأسبوع القادم. أجب بنقاط مرقمة بالعربية.`,
    });

    const reviewDoc = {
      userId, reports, lessons,
      createdAt: new Date(), period: weekKey(),
    };
    const ref = await adminDb.collection('weekly_reviews').add(reviewDoc);
    await publishEvent({ topic: 'weekly_review.created', userId, source: 'weekly_reviewer', payload: { reviewId: ref.id } });

    return { reviewId: ref.id, ...reviewDoc };
  }, { model: geminiModel('flash'), input: { userId }, toolsUsed: ['reviewer.synthesize'] });
}

function weekKey() {
  const d = new Date();
  const day = d.getDay();
  const start = new Date(d); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - day);
  return start.toISOString().slice(0, 10);
}

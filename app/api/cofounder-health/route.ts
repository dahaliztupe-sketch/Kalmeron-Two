import { geminiModel } from '@/src/lib/model-ids';
import { NextRequest, NextResponse } from 'next/server';
import { withMeteredAIGuard, meteredText } from '@/src/lib/llm/metered-route';
import { cofounderHealthCheckAction } from '@/src/ai/agents/cofounder-coach/agent';

/** سقف الدالة: نافذة البوابة أطول من سقف المنصّة (انظر metered-route.ts). */
export const maxDuration = 60;

export const POST = withMeteredAIGuard(
  { agent: 'CofounderHealth', rateLimit: { limit: 8, guestLimit: 2 } },
  async (request, ctx) => {

  try {
    const body = await request.json();
    const mode = body.mode as string | undefined;
    const founders = body.founders ?? [];
    const companyStage = ctx.sanitize(String(body.companyStage ?? 'idea').slice(0, 100));
    const specificChallenges = body.specificChallenges ? ctx.sanitize(String(body.specificChallenges).slice(0, 1000)) : undefined;

    if (!Array.isArray(founders) || founders.length < 1) {
      return NextResponse.json({ error: 'At least 1 founder required' }, { status: 400 });
    }

    // Agreement generation mode
    if (mode === 'agreement') {
      const { generateText } = await import('ai');
      const { google } = await import('@/src/lib/gemini');
      const MODEL = google(geminiModel('pro'));
      const companyName = ctx.sanitize(String(body.companyName ?? 'الشركة').slice(0, 200));
      const companyType = ctx.sanitize(String(body.companyType ?? 'LLC').slice(0, 50));
      const terms = body.terms ?? {};

      const foundersText = founders.map((f: { name: string; role: string; equity: number; answers?: Record<string, string> }) =>
        `- ${f.name || 'مؤسس'} (${f.role || 'دور'}): ${f.equity}% — مسؤوليات: ${f.answers?.responsibilities || 'غير محددة'}, الالتزام: ${f.answers?.commitment || 'full-time'}`
      ).join('\n');

      const text = await meteredText(ctx, {
        model: MODEL,
        maxOutputTokens: 6000,
        system: `أنت مستشار قانوني متخصص في اتفاقيات التأسيس للشركات الناشئة في مصر. أنشئ مسودة اتفاقية مؤسسين شاملة باللغة العربية.`,
        prompt: `أنشئ اتفاقية مؤسسين لـ:
الشركة: ${companyName} (${companyType})
المؤسسون:
${foundersText}
الشروط: Vesting ${terms.vestingPeriod || 4} سنوات، Cliff ${terms.cliffMonths || 12} شهراً، ملكية IP: ${terms.ipOwnership || 'الشركة'}، عدم منافسة: ${terms.nonCompete || 'سنتان'}، حل النزاعات: ${terms.disputeResolution || 'تحكيم تجاري'}

اكتب اتفاقية مفصّلة تشمل: ديباجة، تعريفات، توزيع الحصص، Vesting schedule، أدوار ومسؤوليات، اتخاذ القرار، IP، سرية، عدم منافسة، الخروج، حل النزاعات، أحكام ختامية.`,
      });

      return NextResponse.json({ result: text });
    }

    const result = await cofounderHealthCheckAction({ founders, companyStage, specificChallenges });
    return NextResponse.json({ result });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
});

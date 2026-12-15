/**
 * POST /api/cap-table/analyze
 * Analyzes cap table and calculates dilution for Egyptian startups.
 */
import { geminiModel } from '@/src/lib/model-ids';
import { NextRequest, NextResponse } from 'next/server';
import { withMeteredAIGuard, meteredText } from '@/src/lib/llm/metered-route';
import { google } from '@/src/lib/gemini';

export const runtime = 'nodejs';

export const dynamic = 'force-dynamic';

/** سقف الدالة: نافذة البوابة أطول من سقف المنصّة (انظر metered-route.ts). */
export const maxDuration = 60;

const MODEL = google(geminiModel('flash'));

export const POST = withMeteredAIGuard(
  { agent: 'CapTable', rateLimit: { limit: 15, guestLimit: 3 } },
  async (request, ctx) => {

  try {
    const body = await request.json();
    const shareholders = body.shareholders ?? [];
    const newRound = body.newRound ?? null;
    const companyName = ctx.sanitize(String(body.companyName ?? 'الشركة').slice(0, 100));

    if (!Array.isArray(shareholders) || shareholders.length === 0) {
      return NextResponse.json({ error: 'shareholders required' }, { status: 400 });
    }

    if (shareholders.length > 200) {
      return NextResponse.json({ error: 'too_many_shareholders', max: 200 }, { status: 400 });
    }

    // Cap every field that reaches the prompt: an unbounded name or role is both
    // a cost problem and an injection surface.
    const shareholdersSummary = shareholders
      .slice(0, 200)
      .map((s: { name: string; role: string; shares: number; type: string }) => {
        const name = ctx.sanitize(String(s?.name ?? '').slice(0, 100));
        const role = ctx.sanitize(String(s?.role ?? '').slice(0, 100));
        const type = ctx.sanitize(String(s?.type ?? '').slice(0, 50));
        const shares = Number.isFinite(Number(s?.shares)) ? Number(s?.shares) : 0;
        return `- ${name} (${role}): ${shares} سهم — ${type}`;
      })
      .join('\n');

    const totalShares = shareholders.reduce((sum: number, s: { shares: number }) => sum + Number(s.shares), 0);

    const roundInfo = newRound
      ? `\n\nجولة استثمار جديدة:\n- المبلغ: ${newRound.amount}\n- التقييم Pre-Money: ${newRound.valuation}\n- المستثمر: ${newRound.investorName || 'مستثمر جديد'}`
      : '';

    const text = await meteredText(ctx, {
      model: MODEL,
      system: `أنت مستشار مالي متخصص في هيكلة الملكية للشركات الناشئة المصرية والعربية. خبرتك في Cap Tables وجولات الاستثمار وحقوق ESOP.`,
      prompt: `حلّل جدول الحصص التالي لشركة "${companyName}":

المساهمون الحاليون:
${shareholdersSummary}

إجمالي الأسهم الحالية: ${totalShares} سهم
${roundInfo}

قدّم تحليلاً يشمل:

## 📊 ملخص الملكية الحالية
(جدول بالنسب المئوية لكل مساهم)

## 💰 التقييم الحالي
(إذا توفرت بيانات الجولة السابقة)

${newRound ? `## 🔄 تأثير الجولة الجديدة (Dilution Analysis)
(احسب النسب الجديدة بعد الجولة)

## 📉 نسبة التخفيف لكل مساهم
(كم خسر كل مساهم من نسبته؟)

## 💵 Post-Money Valuation` : ''}

## ⚠️ مخاطر هيكل الملكية
(هل هناك تركيز كبير؟ هل ESOP مناسب؟)

## 💡 توصيات
(ما الذي يجب تحسينه في هيكل الملكية للمرحلة القادمة؟)

## 📋 هيكل ESOP الموصى به
(نسبة ووقت التخصيص المناسبين للمرحلة)`,
    });

    return NextResponse.json({ result: text });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
});

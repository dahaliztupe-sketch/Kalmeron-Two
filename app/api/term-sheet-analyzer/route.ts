/**
 * POST /api/term-sheet-analyzer
 * Analyzes term sheets and identifies risky/unusual clauses for MENA startups.
 */
import { geminiModel } from '@/src/lib/model-ids';
import { NextRequest, NextResponse } from 'next/server';
import { withMeteredAIGuard, meteredText } from '@/src/lib/llm/metered-route';
import { google } from '@/src/lib/gemini';

export const runtime = 'nodejs';

export const dynamic = 'force-dynamic';

/** سقف الدالة: نافذة البوابة أطول من سقف المنصّة (انظر metered-route.ts). */
export const maxDuration = 60;

const MODEL = google(geminiModel('pro'));

export const POST = withMeteredAIGuard(
  { agent: 'TermSheetAnalyzer', rateLimit: { limit: 8, guestLimit: 2 } },
  async (request, ctx) => {

  try {
    const body = await request.json();
    const termSheetText = ctx.sanitize(String(body.termSheetText ?? '').slice(0, 15000));
    const investmentAmount = ctx.sanitize(String(body.investmentAmount ?? '').slice(0, 200));
    const roundType = ctx.sanitize(String(body.roundType ?? 'Seed').slice(0, 50));

    if (!termSheetText.trim() || termSheetText.trim().length < 100) {
      return NextResponse.json({ error: 'term sheet text required (min 100 chars)' }, { status: 400 });
    }

    const text = await meteredText(ctx, {
      model: MODEL,
      system: `أنت مستشار قانوني ومالي متخصص في صفقات الاستثمار في الشركات الناشئة في مصر ومنطقة MENA. خبرتك في تحليل Term Sheets ووثائق الاستثمار وتحديد البنود الخطيرة.

تحديداً: أنت تعرف الفرق بين الشروط المعتادة في السوق المصري والخليجي والشروط غير المعتادة التي تضرّ برائد الأعمال.`,
      prompt: `حلّل الـ Term Sheet التالي وقدّم تقييماً شاملاً بالعربي:

نوع الجولة: ${roundType}
مبلغ الاستثمار: ${investmentAmount || 'غير محدد'}

نص الـ Term Sheet:
${termSheetText}

قدّم تحليلاً منظماً يشمل:

## 📋 ملخص الصفقة
(أبرز البنود في 5 نقاط)

## ✅ البنود المقبولة والمعتادة
(قائمة بالبنود الطبيعية في هذا النوع من الصفقات مع شرح مختصر)

## ⚠️ البنود التي تحتاج تفاوضاً
(بنود غير معتادة أو يمكن التفاوض عليها — مع اقتراح البديل)

## 🚨 البنود الخطيرة (Red Flags)
(بنود تحمي المستثمر بشكل مفرط على حساب المؤسس — مع تفسير الخطر)

## 📊 مقارنة بمعايير السوق المصري والخليجي
(كيف تقاس هذه الشروط مقارنة بالسوق المحلي؟)

## 💡 نصائح للتفاوض
(أهم 3-5 نقاط يجب التفاوض عليها قبل التوقيع)

## 🎯 التقييم الإجمالي
(من 10 — هل الـ Term Sheet جيد لرائد الأعمال؟)

تنبيه: ذكّر القارئ بالحصول على استشارة محامٍ متخصص قبل التوقيع.`,
    });

    return NextResponse.json({ result: text });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
});

/**
 * POST /api/okr/generate
 * AI-powered custom OKR generation based on a user-provided goal description.
 * Used by the plan/page.tsx AI OKR generator.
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
  { agent: 'OKRGenerate', rateLimit: { limit: 10, guestLimit: 3 } },
  async (req, ctx) => {
  if (ctx.isGuest) return NextResponse.json({ error: 'auth_required' }, { status: 401 });

  const body = await req.json().catch(() => ({})) as Record<string, string>;
  const goal = ctx.sanitize(body.goal?.trim() || '');
  const quarter = ctx.sanitize(body.quarter?.trim() || `Q${Math.ceil((new Date().getMonth() + 1) / 3)} ${new Date().getFullYear()}`);

  if (!goal) {
    return NextResponse.json({ error: 'يرجى وصف هدفك أو فكرتك' }, { status: 400 });
  }

  const prompt = `بناءً على الهدف التالي لرائد الأعمال، صغ OKR احترافياً واضح وقابل للقياس:

الهدف: ${goal}
الفصل: ${quarter}

اكتب OKR جاهزاً للتنفيذ يشمل:

## 🎯 الهدف (Objective)
جملة هدف طموحة وملهمة لا تتجاوز سطرين.

## 📊 النتائج الرئيسية (Key Results) — ٣ إلى ٥ نتائج
لكل نتيجة:
- **KR:** وصف النتيجة
- **المقياس:** ما الرقم أو النسبة المستهدفة؟
- **كيف تقيسه:** الأداة أو المصدر

## 📅 الجدول الزمني
كيف يُقسَّم الهدف على أشهر الفصل؟

## ⚠️ المخاطر والعوائق المحتملة
أبرز ٢-٣ مخاطر وكيف تتجنبها.

## ✅ تعريف النجاح
متى تعتبر هذا الفصل ناجحاً تحديداً؟

اجعل OKR واقعياً ومناسباً لرائد الأعمال العربي في السوق المصري والعربي.`;

  try {
    const text = await meteredText(ctx, {
      model: MODEL,
      system: `أنت مستشار استراتيجي متخصص في OKRs وتخطيط الشركات الناشئة.
تكتب بالعربية الاحترافية مع أمثلة ومقاييس واقعية وقابلة للتطبيق.
اجعل النتائج الرئيسية محددة وقابلة للقياس (SMART).`,
      prompt,
      maxOutputTokens: 1500,
    });
    return NextResponse.json({ result: text });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'فشل إنشاء OKR';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
});

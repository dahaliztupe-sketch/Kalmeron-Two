/**
 * POST /api/first-100
 * Generates a "First 100 Customers" strategy for Egyptian startups.
 * Uses Gemini 2.5 Flash to produce a practical, actionable playbook.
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
  { agent: 'First100', rateLimit: { limit: 15, guestLimit: 3 } },
  async (request, ctx) => {

  try {
    const body = await request.json();
    const product = ctx.sanitize(String(body.product ?? '').slice(0, 2000));
    const segment = ctx.sanitize(String(body.segment ?? '').slice(0, 500));
    const channel = ctx.sanitize(String(body.channel ?? '').slice(0, 300));
    const stage = ctx.sanitize(String(body.stage ?? 'pre-product').slice(0, 100));
    const budget = ctx.sanitize(String(body.budget ?? '').slice(0, 200));

    if (!product.trim()) {
      return NextResponse.json({ error: 'product description required' }, { status: 400 });
    }

    const text = await meteredText(ctx, {
      model: MODEL,
      system: `أنت "استراتيجي النمو الأول" في منصة كلميرون — متخصص في مساعدة الشركات الناشئة المصرية والعربية على اكتساب أول 100 عميل بدون ميزانية تسويق ضخمة.

خبرتك تشمل: Growth Hacking، Lean Startup، Mom Test، Community-Led Growth، الأسواق الناشئة.
أسلوبك: عملي جداً، بخطوات قابلة للتنفيذ اليوم لا الشهر القادم.`,

      prompt: `ساعدني في بناء استراتيجية اكتساب أول 100 عميل:

المنتج/الخدمة: ${product}
الشريحة المستهدفة: ${segment || 'غير محددة'}
القناة المفضّلة: ${channel || 'مفتوحة'}
المرحلة الحالية: ${stage}
الميزانية المتاحة: ${budget || 'محدودة جداً'}

أنشئ خطة تفصيلية تشمل:

## 🎯 الشريحة الأولى المثالية
(من هو عميلك الأول المثالي — كن محدداً جداً)

## 📞 الـ 10 أيام الأولى: الخطة اليومية
(ماذا تفعل كل يوم لتجد أول 10 عملاء)

## 🔑 القنوات الأكثر فعالية لهذا المنتج في السوق المصري
(مرتّبة بالأولوية مع سبب الاختيار)

## 💬 Script المحادثة الأولى
(ماذا تقول عند الاتصال أو الاجتماع الأول؟)

## 🎁 العرض الأولي الذي لا يُرفَض
(كيف تصيغ عرضك الأول للعملاء الأوائل؟)

## 📊 المقاييس التي تتبعها يومياً

## ⚠️ الأخطاء الشائعة التي يقع فيها المؤسسون في مرحلة الـ 100 عميل الأولى`,
    });

    return NextResponse.json({ result: text });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
});

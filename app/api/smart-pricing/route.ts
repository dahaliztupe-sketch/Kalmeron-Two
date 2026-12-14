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
  { agent: 'SmartPricing', rateLimit: { limit: 15, guestLimit: 3 } },
  async (request, ctx) => {

  try {
    const body = await request.json();
    const product = ctx.sanitize(String(body.product ?? '').slice(0, 2000));
    const model = ctx.sanitize(String(body.model ?? 'subscription').slice(0, 100));
    const segment = ctx.sanitize(String(body.segment ?? '').slice(0, 500));
    const currency = ctx.sanitize(String(body.currency ?? 'EGP').slice(0, 10));
    const competitors = ctx.sanitize(String(body.competitors ?? '').slice(0, 500));
    const cogs = ctx.sanitize(String(body.cogs ?? '').slice(0, 300));

    if (!product.trim()) {
      return NextResponse.json({ error: 'product description required' }, { status: 400 });
    }

    const text = await meteredText(ctx, {
      model: MODEL,
      maxOutputTokens: 4096,
      system: `أنت "مستشار التسعير الاستراتيجي" في منصة كلميرون — متخصص في بناء استراتيجيات تسعير للشركات الناشئة المصرية والعربية.

تعتمد على:
- Value-Based Pricing (التسعير القائم على القيمة)
- Competitive Analysis
- Egyptian/Arab market psychology (السيكولوجية السعرية المحلية)
- SaaS & Product pricing best practices

مبدأك: السعر الصح هو السعر الذي يعكس القيمة ويتحمّله السوق ويُولّد أرباحاً.`,

      prompt: `بنِ استراتيجية تسعير متكاملة:

المنتج/الخدمة: ${product}
نموذج التسعير المُفضَّل: ${model}
الشريحة المستهدفة: ${segment || 'غير محددة'}
العملة: ${currency}
أسعار المنافسين: ${competitors || 'غير متاحة'}
تكلفة الخدمة (COGS): ${cogs || 'غير محددة'}

أنشئ استراتيجية تسعير تشمل:

## ⚖️ مقارنة مناهج التسعير الثلاثة
قيّم كل منهج بوضوح لهذا المنتج تحديداً:

| المنهج | السعر المُقدَّر | المبرر | الملاءمة لهذا المنتج |
|--------|--------------|--------|----------------------|
| **Cost-Plus** (التكلفة + هامش ربح) | ... | COGS + X% | ✅/⚠️/❌ — السبب |
| **Value-Based** (القيمة المُدرَكة) | ... | ما يوفره على العميل | ✅/⚠️/❌ — السبب |
| **Competitive** (محاذاة المنافسين) | ... | بناءً على السوق | ✅/⚠️/❌ — السبب |

**المنهج الموصى به:** اذكر أيها أنسب ولماذا.

## 💰 السعر الموصى به
(رقم واضح أو نطاق — مبني على المنهج الموصى به)

## 📦 هيكل الخطط المقترح
(إذا كان Tiered/Freemium — حدّد كل خطة بمحتواها وسعرها)

## 🧠 سيكولوجية التسعير
(تقنيات Pricing Psychology المناسبة للسوق العربي)

## 📈 مسار رفع الأسعار
(كيف ترفع السعر مع نمو المنتج؟)

## ⚠️ الأخطاء الشائعة في تسعير هذا النوع من المنتجات
(في السوق المصري تحديداً)

## 🔢 هامش الربح المتوقع
(تقدير مبني على COGS إذا كانت متاحة)

## 💡 توصية نهائية
(جملة واحدة — ما أهم شيء يجب تذكّره؟)`,
    });

    return NextResponse.json({ result: text });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
});

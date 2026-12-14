import { NextRequest, NextResponse } from 'next/server';
import { withMeteredAIGuard, meteredText } from '@/src/lib/llm/metered-route';
import { MODELS } from '@/src/lib/gemini';

/** سقف الدالة: نافذة البوابة أطول من سقف المنصّة (انظر metered-route.ts). */
export const maxDuration = 60;

export const POST = withMeteredAIGuard(
  { agent: 'PitchPractice', rateLimit: { limit: 15, guestLimit: 3 } },
  async (request, ctx) => {

  try {
    const body = await request.json();
    const mode = body.mode as string;

    if (mode === 'feedback') {
      const pitch = ctx.sanitize(String(body.pitch ?? '').slice(0, 5000));
      const audience = ctx.sanitize(String(body.audience ?? 'مستثمر').slice(0, 200));
      if (!pitch.trim() || pitch.length < 50) {
        return NextResponse.json({ error: 'pitch is required (min 50 chars)' }, { status: 400 });
      }

      const text = await meteredText(ctx, {
        model: MODELS.PRO,
        system: `أنت مدرب متخصص في Pitch Coaching للشركات الناشئة في مصر والمنطقة العربية.
مهمتك: تقييم عروض المؤسسين وتقديم تغذية راجعة قابلة للتطبيق فوراً.
المعايير: الوضوح، الإقناع، بنية القصة، الأدلة والأرقام، قوة الـ CTA.
أسلوبك: دافئ لكن صريح — لا مجاملات فارغة، مثل مدرب YC الحقيقي.`,
        prompt: `المستثمر المستهدف: ${audience}

نص العرض:
---
${pitch}
---

قدّم تقييماً شاملاً يشمل:
## 🎯 الدرجة الكلية: X/10

## ✅ نقاط القوة (ما يعمل بشكل رائع)
(٣ نقاط على الأقل)

## ⚠️ نقاط التحسين الفورية
(الأهم أولاً — مرتّبة بالأولوية)

## 🔴 الثغرات الحرجة
(ما قد يرفضك بسببه المستثمر)

## 💡 اقتراحات الإعادة الصياغة
(أعِد كتابة ٢-٣ جمل ضعيفة بشكل أقوى)

## ❓ أسئلة المستثمر المتوقعة
(٥ أسئلة ستواجهها في الاجتماع)

## 🎬 الخطوة التالية
(تعليمة واحدة واضحة للمؤسس)`,
      });

      return NextResponse.json({ result: text, mode: 'feedback' });
    }

    if (mode === 'questions') {
      const idea = ctx.sanitize(String(body.idea ?? '').slice(0, 2000));
      const stage = ctx.sanitize(String(body.stage ?? 'early').slice(0, 100));
      if (!idea.trim()) return NextResponse.json({ error: 'idea required' }, { status: 400 });

      const text = await meteredText(ctx, {
        model: MODELS.FLASH,
        system: `أنت مستثمر متمرّس في السوق المصري (مثل Algebra Ventures / Flat6Labs).
مهمتك: توليد الأسئلة الصعبة التي ستطرحها على المؤسسين خلال الـ pitch.`,
        prompt: `الفكرة: ${idea}
المرحلة: ${stage}

اطرح ١٠ أسئلة صعبة ومباشرة كما يفعل المستثمرون الحقيقيون.
رتّبها من الأصعب للأسهل.
أضف بعد كل سؤال تلميحاً صغيراً: ما الذي يريد المستثمر سماعه؟`,
      });

      return NextResponse.json({ result: text, mode: 'questions' });
    }

    return NextResponse.json({ error: 'invalid mode' }, { status: 400 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
});

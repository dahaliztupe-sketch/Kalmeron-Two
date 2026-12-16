/**
 * رد الخطأ الداخلي: رمز ثابت للمستخدم، والسبب في السجل.
 *
 * `error: msg` في رد 500 يحمل رسالة Firestore أو المزوّد كما هي: مسارات
 * المجموعات والوثائق، وأسماء المشاريع، وأحياناً أجزاء من الطلب. لا شيء منها
 * يفيد المستخدم، وكلها تفيد من يجرّب أن يعرف شكل ما تحت التطبيق.
 *
 * #710 فعل هذا لـ`guardedRoute`، و#732 و#737 لمسارين يبنون ردودهم بأنفسهم.
 * هذا الملف هو الشكل الواحد للبقية.
 */
import { NextResponse } from 'next/server';
import { logger } from '@/src/lib/logger';

export function internalError(
  event: string,
  error: unknown,
  context: Record<string, unknown> = {},
): NextResponse {
  return NextResponse.json({ error: 'internal_error', ref: failureRef(event, error, context) }, {
    status: 500,
  });
}

/**
 * المرجع نفسه عندما لا يكون الرد `NextResponse`: مصفوفة نتائج فيها قناة فشلت،
 * أو حدث داخل بثّ. الشكل واحد والسجل واحد، فيبقى المرجع مفهوماً في كل مكان
 * ويستطيع من يقرأ الشكوى أن يجد السطر الذي يخصها.
 */
export function failureRef(
  event: string,
  error: unknown,
  context: Record<string, unknown> = {},
): string {
  // مرجع قصير يربط ما رآه المستخدم بما في السجل. بدونه يصل التقرير "حدث خطأ"
  // ولا طريقة لمعرفة أي سطر يخصه بين عشرات الخطوات اليومية.
  const ref = globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 8);
  logger.error({
    event,
    ref,
    error: error instanceof Error ? error.message : typeof error === 'string' ? error : 'unknown_error',
    ...context,
  });
  return ref;
}

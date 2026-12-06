/**
 * حالة فشل الدور في المحادثة.
 *
 * قبل هذا الملف كان فشل الدور يُعرض مرتين: توست عائم، وفقاعة تحمل نص الخطأ
 * وتحت الأجواء نفسها التي تحمل إجابة (نسخ، إجابة جيدة، إجابة سيئة، نسبة إلى
 * وكيل). المستخدم يرى خطأين لسؤال واحد، ويستطيع «تقييم» رسالة لم تصل.
 *
 * القاعدة الآن: خطأ واحد، في مكانه، بلا نسبة إلى وكيل وبلا أدوات تقييم.
 */

export interface BubbleShape {
  role: "user" | "assistant" | string;
  content?: string;
  failed?: boolean;
  timedOut?: boolean;
}

export const FAILURE_TITLE = "تعذّر إكمال هذا الرد";
export const FAILURE_BODY =
  "لم يكتمل الرد هذه المرة. لم يُخصم رصيد لهذه المحاولة، جرّب إرسال السؤال مرة أخرى.";

/** هل هذه الفقاعة فشل دور، لا إجابة؟ */
export function isFailureBubble(m: BubbleShape): boolean {
  if (m.role === "user") return false;
  return m.failed === true || m.timedOut === true;
}

/** النسخ والتقييم لأجوبة وصلت فقط. */
export function bubbleShowsActions(m: BubbleShape): boolean {
  if (isFailureBubble(m)) return false;
  return Boolean(m.content && m.content.trim().length > 0);
}

/**
 * نسبة الفقاعة إلى وكيل. الفشل ليس رأي وكيل، فلا يُنسب إلى أحد؛ والقيمة null
 * تعني «بلا نسبة».
 */
export function bubbleAttribution(m: BubbleShape): "assistant" | null {
  if (m.role === "user") return null;
  return isFailureBubble(m) ? null : "assistant";
}

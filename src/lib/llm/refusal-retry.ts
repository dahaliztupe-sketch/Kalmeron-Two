/**
 * إعادة محاولة واحدة عند رفض المزوّد (429 / نفاد حصة)، بانتباه زمني قصير.
 *
 * الرفض ليس خطأ في الطلب: المزوّد ردّ ورفض. في الخطة المجانية يحدث الرفض
 * أحياناً على نداء واحد ثم ينجح الذي بعده، فمحاولة ثانية واحدة بعد انتظار
 * قصير تُنقذ الدور. أما محاولة ثالثة فتُطيل انتظار المستخدم بلا فائدة، لأن
 * الرفض المستمر معناه أن الحصة نفدت فعلاً، وحينها يجب أن تصل رسالة صريحة
 * بوقت العودة بدل مزيد من المحاولات.
 *
 * لا يُعاد أي خطأ آخر: خطأ حقيقي يجب أن يظهر، لا أن يُخفيه التكرار.
 */
import { providerRefusal } from './provider-refusal';

export interface RefusalRetryOptions {
  /** عدد المحاولات الإضافية بعد الأولى. الافتراضي 1. */
  retries?: number;
  /** انتظار أولي بالمللي ثانية، يتضاعف مع كل محاولة. الافتراضي 900. */
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function withRefusalRetry<T>(fn: () => Promise<T>, options: RefusalRetryOptions = {}): Promise<T> {
  const retries = Math.max(0, options.retries ?? 1);
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? 900);
  const sleep = options.sleep ?? defaultSleep;

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt === retries || !providerRefusal(err)) throw err;
      await sleep(baseDelayMs * 2 ** attempt);
    }
  }
  throw lastError;
}

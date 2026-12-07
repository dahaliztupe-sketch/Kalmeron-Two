/**
 * هل تستطيع حاسبة مصر أن تحسب في هذا النشر؟
 *
 * كل رقم في الصفحة يأتي من خدمة حساب خارجية (sidecar) تعمل على localhost:8008،
 * وهي غير موجودة على النشر الحالي: فحص الصحة يقول unreachable دائماً. النتيجة
 * أن الصفحة كانت تعرض نموذجاً وزر «احسب الآن» ثم تفشل بعد الضغط.
 *
 * هذا الملف هو القرار الوحيد: متاحة فقط عندما يقول فحص الصحة إنها تعمل، أو
 * عندما لا نعرف بعد (null) فلا نخفي واجهة عاملة بسبب فحص متعثّر.
 */
import { isWorkerUp, type WorkerStatus } from "@/src/hooks/useWorkersHealth";

export const EGYPT_CALC_WORKER = "egyptCalc";

export function egyptCalcAvailable(
  workers: Record<string, WorkerStatus> | null,
): boolean {
  return isWorkerUp(workers, EGYPT_CALC_WORKER);
}

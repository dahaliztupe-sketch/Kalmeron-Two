/**
 * سطر الجاهزية في صفحة الحالة.
 *
 * الصفحة كانت تكتب «نسبة الجاهزية خلال آخر 2880 دقيقة: 100.00%»، والحقيقة أن
 * المهمة تعمل مرة كل يوم: ثلاث قياسات متباعدة قدّمَت نفسها كأنها مراقبة
 * مستمرة على مدى يومين. النسبة صحيحة، والوصف ليس كذلك. هنا يُقال العدد.
 */
export interface UptimeSummary {
  uptimePct?: number | null;
  windowMinutes?: number | null;
  samples?: number | null;
  okSamples?: number | null;
}

export function uptimeLabel(s: UptimeSummary): string | null {
  const pct = s.uptimePct;
  if (typeof pct !== 'number' || !Number.isFinite(pct)) return null;
  const shown = `${pct.toFixed(2)}%`;

  if (typeof s.samples === 'number' && s.samples > 0) {
    const ok =
      typeof s.okSamples === 'number'
        ? s.okSamples
        : Math.round((pct / 100) * s.samples);
    const window =
      typeof s.windowMinutes === 'number' && s.windowMinutes > 0
        ? ` خلال آخر ${s.windowMinutes} دقيقة`
        : '';
    return `نجحت ${ok} من ${s.samples} قياسات${window} (${shown}) — قياسات متباعدة، لا مراقبة مستمرة`;
  }

  // ملخّص كُتب قبل إضافة العدّاد: لا يُدّعى نافذة زمنية بلا عدد قياسات.
  return `نسبة نجاح القياسات المسجّلة: ${shown}`;
}

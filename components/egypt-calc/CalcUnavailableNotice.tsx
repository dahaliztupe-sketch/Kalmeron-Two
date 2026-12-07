/**
 * حالة «الحاسبة متوقفة»: تُقال صريحة بدل نموذج لا ينجح.
 *
 * لا زر هنا بقصد: النموذج مخفي في هذه الحالة، فلا شيء يُرسل ولا رقم يُخترع.
 */
export function CalcUnavailableNotice() {
  return (
    <div className="rounded-xl border border-amber-400/25 bg-amber-400/[0.06] px-4 py-3 space-y-1.5">
      <p className="text-sm font-semibold text-amber-100">الحاسبة متوقفة في هذا النشر</p>
      <p className="text-xs text-amber-100/80 leading-relaxed">
        خدمة الحساب التي تعطي كل رقم في هذه الصفحة غير منشورة هنا، فلا يوجد ما يحسب.
        أخفينا النموذج بدل أن يرسل أرقامك إلى خدمة غير موجودة، ولن نعرض تقديراً من عندنا.
      </p>
    </div>
  );
}

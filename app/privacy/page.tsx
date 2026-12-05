import { CONTACT_EMAIL } from "@/src/lib/site";
import { PublicShell } from "@/components/layout/PublicShell";
import Link from "next/link";

export const metadata = {
  title: "سياسة الخصوصية | كلميرون",
  description: "سياسة خصوصية Kalmeron AI: كيف نجمع بياناتك ونستخدمها ونحميها وفق قانون حماية البيانات رقم 151 لسنة 2020 وLGPD. حقوقك في الوصول، التصحيح، والمحو.",
};

export default function PrivacyPage() {
  return (
    <PublicShell>
      <div className="max-w-4xl mx-auto py-12 px-4" dir="rtl">
        <h1 className="text-4xl font-bold mb-2 text-[rgb(var(--brand-cyan))]">سياسة الخصوصية وحماية البيانات</h1>
        <p className="text-neutral-400 text-sm mb-10">آخر تحديث: ديسمبر 2026</p>

        <div className="space-y-10 text-neutral-300 leading-relaxed text-sm md:text-base">

          <section className="glass p-8 rounded-3xl space-y-3">
            <h2 className="text-2xl font-semibold text-white">1. التوافق التنظيمي (PDPL & GDPR)</h2>
            <p>
              تعمل منصة <strong>كلميرون</strong> على مواءمة ممارساتها مع أحكام{" "}
              <strong>قانون حماية البيانات الشخصية المصري رقم 151 لسنة 2020</strong>{" "}
              ولائحته التنفيذية الصادرة في نوفمبر 2025، ولم يُجرَ تدقيق امتثال مستقل بعد، ولا ندّعي الامتثال الكامل للائحة GDPR الأوروبية. نعالج بياناتك على أساس قانوني شفاف يتمثل في موافقتك
              الصريحة وضرورة تقديم الخدمة المتعاقد عليها.
            </p>
          </section>

          <section className="glass p-8 rounded-3xl space-y-3">
            <h2 className="text-2xl font-semibold text-white">2. البيانات التي نجمعها</h2>
            <ul className="list-disc list-inside space-y-2">
              <li>بيانات التعريف: الاسم، البريد الإلكتروني، الصورة الشخصية (من Google).</li>
              <li>بيانات الملف الريادي: مرحلة المشروع، المجال، المحافظة.</li>
              <li>بيانات الاستخدام: سجل المحادثات، الأفكار المحلّلة، خطط الأعمال المنشأة.</li>
              <li>بيانات الفوترة: رصيد النقاط، سجل الاشتراكات (دون بيانات بطاقة الائتمان).</li>
              <li>بيانات تقنية: عنوان IP (لتحديد العملة والحدّ من الإساءة)، اللغة.</li>
            </ul>
          </section>

          <section className="glass p-8 rounded-3xl space-y-3">
            <h2 className="text-2xl font-semibold text-white">3. كيف نستخدم بياناتك</h2>
            <ul className="list-disc list-inside space-y-2">
              <li>تخصيص المخرجات الاستراتيجية للمساعدين بناءً على سياق مشروعك.</li>
              <li>تحسين أداء المنصة ونماذج الذكاء الاصطناعي الداخلية فقط.</li>
              <li>إرسال إشعارات خدمية (لا تسويقية) تتعلق بالاشتراك والرصيد.</li>
              <li><strong>لا نبيع بياناتك لأي طرف ثالث في أي حال من الأحوال.</strong></li>
            </ul>
          </section>

          <section className="glass p-8 rounded-3xl space-y-3">
            <h2 className="text-2xl font-semibold text-white">4. حقوق المستخدم (وفق قانون 151)</h2>
            <ul className="list-disc list-inside space-y-2">
              <li><strong>حق الوصول:</strong> طلب نسخة كاملة من بياناتك في أي وقت.</li>
              <li><strong>حق التصحيح:</strong> تعديل بياناتك الشخصية من صفحة الملف الشخصي.</li>
              <li><strong>حق النسيان (الحذف):</strong> طلب المسح الكامل لجميع بياناتك.</li>
              <li><strong>حق الاعتراض:</strong> الاعتراض على أي معالجة غير ضرورية لبياناتك.</li>
            </ul>
          </section>

          <section className="glass p-8 rounded-3xl space-y-3 border border-[rgb(var(--brand-cyan))]/20">
            <h2 className="text-2xl font-semibold text-white">5. آلية طلب حذف البيانات (حق النسيان)</h2>
            <p>
              يمكنك طلب الحذف الكامل لحسابك وجميع بياناتك المرتبطة به بثلاث طرق:
            </p>
            <ol className="list-decimal list-inside space-y-2">
              <li>
                <strong>حذف الحساب وكل البيانات:</strong>{" "}
                <Link href="/settings/privacy" className="text-[rgb(var(--brand-cyan))] hover:underline">
                  صفحة الخصوصية في الإعدادات ← زر &quot;حذف الحساب نهائيًا&quot;
                </Link>
                . يحذف حساب الدخول وبياناتك المحفوظة فوراً.
              </li>
              <li>
                <strong>حذف البيانات مع الإبقاء على حساب الدخول:</strong>{" "}
                <Link href="/settings" className="text-[rgb(var(--brand-cyan))] hover:underline">
                  صفحة الإعدادات ← تبويب الخصوصية ← زر &quot;حذف بياناتي نهائيًا&quot;
                </Link>
                .
              </li>
              <li>
                <strong>عبر البريد الإلكتروني:</strong> <a href={`mailto:${CONTACT_EMAIL}`} className="underline" dir="ltr">{CONTACT_EMAIL}</a>
              </li>
            </ol>
            <p className="text-neutral-400 text-sm">
              * يشمل الحذف: بيانات الملف الشخصي، سجل المحادثات، الأفكار، خطط الأعمال،
              الذاكرة الريادية، والمستندات التي رفعتها. تبقى بعد الحذف سجلات قليلة نحتفظ بها
              كسجلات قانونية وأمنية: سجل الموافقات، وسجلات الأمان والتدقيق، والسجلات المالية.
              ولا تشمل العملية النسخ الاحتياطية الدورية.
            </p>
          </section>

          <section className="glass p-8 rounded-3xl space-y-3">
            <h2 className="text-2xl font-semibold text-white">6. الذاكرة والذكاء الاصطناعي</h2>
            <p>
              نقوم بتخزين &quot;ذاكرة عرضية&quot; لفهم تفضيلاتك وتجاربك السابقة لتحسين المخرجات
              الاستراتيجية. تُخزَّن هذه الذاكرة لدى Google Cloud بتشفير افتراضي في السكون، ولا نستخدمها لتدريب نماذج. نصوصك تُرسل إلى مزوّد نماذج الذكاء الاصطناعي لمعالجتها وتسري عليها شروطه. وإذا كانت المعالجة على طبقة مجانية لدى المزوّد فقد يستخدم النصوص لتحسين خدماته وفق شروطه، أما الطبقات المدفوعة فلا يُستخدم فيها المحتوى للتدريب.
            </p>
          </section>

          <section className="glass p-8 rounded-3xl space-y-3">
            <h2 className="text-2xl font-semibold text-white">7. التواصل بشأن الخصوصية</h2>
            <p>
              لأي استفسارات تتعلق بخصوصيتك وبياناتك، راسلنا على <a href={`mailto:${CONTACT_EMAIL}`} className="underline" dir="ltr">{CONTACT_EMAIL}</a>.
            </p>
          </section>

        </div>
      </div>
    </PublicShell>
  );
}

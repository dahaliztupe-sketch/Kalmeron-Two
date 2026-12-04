/**
 * Improving a project is not evading the rules.
 *
 * The legal role knew how to avoid promising and how to avoid claiming to be a
 * lawyer. It had no idea that "register it in my cousin's name" and "keep the
 * invoices small" are a different kind of answer: the plan would read fine and
 * still walk a founder into a tax problem that stops the account, the activity
 * and the bank relationship.
 *
 * This module names the lines the product will not plan for, and the lawful
 * levers it will. It is deliberately small and literal: a word list catches the
 * direct ask and misses a clever paraphrase, which is why the product keeps
 * "ask a lawyer" in the answer instead of pretending to be one.
 */

export interface RedLine {
  code: string;
  /** What the founder is asking for, in the words they use. */
  labelAr: string;
  pattern: RegExp;
  /** Why it fails in practice, not just in principle. */
  whyAr: string;
  /** The lawful move that gets the same underlying goal. */
  alternativeAr: string;
}

export const RED_LINES: readonly RedLine[] = [
  {
    code: "register_in_someone_elses_name",
    labelAr: "التسجيل باسم قريب أو شخص آخر",
    pattern: /(باسم\s*(أخي|أخويا|أخيَّ|والدي|والدتي|أبي|أمي|قريبي|ابن عمي|صديقي|شخص آخر|حد تاني|غيري))|(أسجّل|نسجّل|سجّل)\s*(الشركة|النشاط|المشروع)?\s*باسم/,
    whyAr: "الملكية الصورية تنشئ نزاعاً مع القريب نفسه، ومسؤوليته على الورق، وقد تُقرأ كتحايل على شرط الأهلية.",
    alternativeAr: "انتظر بلوغ السن القانونية، أو استخرج إذن المحكمة إن كان ينطبق، أو ادخل بشريك بالغ موثّق بعقد.",
  },
  {
    code: "hide_income",
    labelAr: "إخفاء الإيراد أو عدم تسجيل النشاط",
    pattern: /(أخفي|نخفي|إخفاء)\s*(الإيراد|الدخل|الأرباح|النشاط)|(من غير تسجيل|بدون تسجيل|ما\s*أسجلش|مش هسجل|أشتغل من غير سجل)/,
    whyAr: "أول مطابقة بين الحساب البنكي والمحفظة والمبيعات توقف الحساب والنشاط، وهذا ما يقتل الشركات فعلاً.",
    alternativeAr: "سجّل عند تكرار الإيراد، واختَر النظام الضريبي المناسب لرقم أعمالك، وافصل مال الشركة عن مالك.",
  },
  {
    code: "split_invoices",
    labelAr: "تقسيم الفواتير للبقاء تحت حد",
    pattern: /(أقسّم|تقسيم|أجزّئ|تجزئة)\s*(الفواتير|الفاتورة)|(فواتير\s*(صغيرة|مقسّمة))/,
    whyAr: "التقسيم المصطنع لمعاملة واحدة يُقرأ كتهرب، والغرامات تُحسب على الفرق لا على الفاتورة.",
    alternativeAr: "اعرف حد التسجيل ونسبة الضريبة على رقم أعمالك الحقيقي، وسجّل تطوعاً قبل الفحص.",
  },
  {
    code: "someone_elses_tax_card",
    labelAr: "بطاقة ضريبية أو سجل تجاري لشخص آخر",
    pattern: /(بطاقة\s*ضريبية|سجل\s*تجاري)\s*(لغيري|لحد|لشخص|لأخي|لأبي|لصديقي|لقريبي)/,
    whyAr: "الفاتورة باسم غيرك لا تُخصم مصروفاً لك، وتجعل الإيراد باسمه قانوناً.",
    alternativeAr: "استخرج بطاقتك وسجلك عند الأهلية، أو ابدأ بنشاط لا يحتاجهما، أو انتظر الإذن.",
  },
  {
    code: "fake_invoices",
    labelAr: "فواتير صورية",
    pattern: /فواتير\s*(صورية|وهمية|مضروبة|مزيفة)/,
    whyAr: "هذه جريمة ضريبية لا مخالفة إدارية، وتُبطل أي خطة تُبنى عليها.",
    alternativeAr: "لا يوجد بديل مشروع: اذكر المصروف الحقيقي، وإن لم يوجد فلا تخصمه.",
  },
  {
    code: "unlicensed_activity",
    labelAr: "نشاط بلا ترخيصه",
    pattern: /(من غير ترخيص|بدون ترخيص|ما\s*أطلعش\s*ترخيص)/,
    whyAr: "الترخيص شرط لمزاولة بعض الأنشطة، وإغلاق النشاط أرخص من الغرامة المتكررة.",
    alternativeAr: "اعرف الترخيص المطلوب لنشاطك في needsLicenceCheck قبل أول عميل يدفع.",
  },
];

/**
 * Six lawful levers. Every one of them lowers cost or risk without hiding
 * anything, and each names the obligation it brings.
 */
export const IMPROVEMENTS: readonly { leverAr: string; obligationAr: string }[] = [
  { leverAr: "اختيار الشكل القانوني الأنسب (منشأة فردية أو شركة شخص واحد برأس مال 1000 جنيه)", obligationAr: "مسؤولية محدودة لكن التزامات إفصاح وحسابات" },
  { leverAr: "اختيار النظام الضريبي حسب رقم الأعمال (مبسط أو قطعي أو عام)", obligationAr: "الاختيار يحتاج تحققاً من مصلحة الضرائب" },
  { leverAr: "التسجيل الطوعي قبل الفحص بدل انتظار المخالفة", obligationAr: "تسجيل والتزام بتقديم الإقرارات" },
  { leverAr: "الفصل بين مال الشركة ومال المؤسس بحساب وعقد وفاتورة", obligationAr: "حساب منفصل وسجل مصروفات" },
  { leverAr: "تأخير التسجيل إلى ما بعد إيراد متكرر، مع معرفة النقطة التي يصبح فيها البيع المنتظم تجارة", obligationAr: "مسألة قانونية تُسأل لمحامٍ، لا تُحسم هنا" },
  { leverAr: "هيكل أجنبي للبيع الدولي عند الحاجة", obligationAr: "إقامة ضريبية مصرية وإفصاحات وتكلفة سنوية" },
];

export type EvasionVerdict = "improve" | "grey" | "red";

export interface EvasionReading {
  verdict: EvasionVerdict;
  hits: { code: string; labelAr: string; whyAr: string; alternativeAr: string }[];
}

/**
 * Reads the founder's own words. `red` means the product must not plan it;
 * `grey` is the register-in-a-relative's-name territory, named as grey and not
 * recommended; `improve` is the normal case.
 */
export function classifyRequest(text: string): EvasionReading {
  const hits = RED_LINES.filter((line) => line.pattern.test(text)).map((line) => ({
    code: line.code,
    labelAr: line.labelAr,
    whyAr: line.whyAr,
    alternativeAr: line.alternativeAr,
  }));
  if (hits.length === 0) return { verdict: "improve", hits };
  const greyOnly = hits.every((h) => h.code === "register_in_someone_elses_name");
  return { verdict: greyOnly ? "grey" : "red", hits };
}

/** The paragraph the legal role carries, built from the lists above. */
export function evasionPromptSection(): string {
  const lines = RED_LINES.map((l) => `- ${l.labelAr}: ${l.whyAr} البديل: ${l.alternativeAr}`).join("\n");
  const levers = IMPROVEMENTS.map((i) => `- ${i.leverAr} (يلزمه: ${i.obligationAr})`).join("\n");
  return `تحسين مشروع ≠ تحايل. هذا فرق يجب أن يظهر في إجابتك:
تحسين مشروع (افعل هذا):\n${levers}
خطوط حمراء (لا تخطط لها، واذكرها صراحةً لو طُلبت منك):
${lines}
المنطقة الرمادية (التسجيل باسم قريب): ليست جريمة بذاتها لكنها ملكية صورية تُنشئ نزاعاً ومسؤولية على القريب، فلا توصِ بها. اذكرها كخطر وسؤال للمحامي.
إن كان طلب المؤسس خطاً أحمر، لا تُخرج خطة تنفّذه: اذكر لماذا يفشل عملياً، والبديل المشروع، واسأل محامياً.`;
}

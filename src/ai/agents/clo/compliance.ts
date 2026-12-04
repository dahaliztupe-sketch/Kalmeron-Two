import { LEGAL_KNOWLEDGE } from "@/src/lib/company/knowledge/legal";

/**
 * The compliance officer the SEO pages advertise, for real.
 *
 * /ai-experts/compliance-officer promises six concrete outputs. Before this
 * module the clo-agent answered every request with one generic legal-analysis
 * prompt, so those six were marketing, not capability. Each task below maps to
 * one advertised capability and tells the model exactly what to produce.
 *
 * The honesty contract is the same one the plan and the legal role use:
 * every item carries a basis tag, anything not grounded in the reviewed
 * knowledge file is "needs a lawyer or the authority", and the output opens
 * and closes by saying it is a draft, not legal advice.
 */

export const COMPLIANCE_TASK_IDS = [
  "law151-checklist",
  "privacy-policy-draft",
  "gdpr-checklist",
  "pdpl-dpl-comparison",
  "kyc-aml-draft",
  "audit-docs-checklist",
] as const;

export type ComplianceTaskId = (typeof COMPLIANCE_TASK_IDS)[number];

interface ComplianceTask {
  id: ComplianceTaskId;
  /** Matches one capability line on /ai-experts/compliance-officer. */
  labelAr: string;
  /** LEGAL_KNOWLEDGE item ids whose text the model must cite as its source. */
  knowledgeIds: string[];
  instructionsAr: string;
}

export const COMPLIANCE_TASKS: readonly ComplianceTask[] = [
  {
    id: "law151-checklist",
    labelAr: "قائمة نقاط امتثال محتملة للقانون 151 ليراجعها محام",
    knowledgeIds: ["pdpl-regs-direct-marketing"],
    instructionsAr: `اكتب قائمة نقاط امتثال لقانون حماية البيانات الشخصية المصري 151/2020 ولوائحه التنفيذية.
كل بند: ما المطلوب، ولماذا (الأساس القانوني)، ووسمه [من نص القانون] أو [افتراض] أو [يحتاج مراجعة محام أو جهة].
لا تخترع أرقام مواد: اذكر رقم المادة فقط إذا ورد في المصدر المرافق أدناه. ماعدا ذلك اكتب «المادة لم تُراجع».`,
  },
  {
    id: "privacy-policy-draft",
    labelAr: "مسودة سياسة خصوصية وشروط استخدام",
    knowledgeIds: ["pdpl-regs-direct-marketing"],
    instructionsAr: `اكتب مسودة سياسة خصوصية عربية واضحة لمنتج رقمي: ما البيانات المجموعة، والغرض، وأساس المعالجة، وحقوق صاحب البيانات، وكيفية ممارستها، والاحتفاظ والحذف، والمشاركة مع الغير.
كل التزام قانوني في المسودة يحمل وسم [من نص القانون] أو [افتراض] أو [يحتاج مراجعة محام أو جهة].
المسودة نقطة بداية لمحامٍ يكيّفها، لا وثيقة نهائية: قل ذلك صراحة في المقدمة.`,
  },
  {
    id: "gdpr-checklist",
    labelAr: "قائمة متطلبات GDPR عند العمل مع عملاء أوروبيين",
    knowledgeIds: [],
    instructionsAr: `اكتب قائمة متطلبات GDPR مبدئية لشركة مصرية تخدم عملاء في الاتحاد الأوروبي: الأساس القانوني للمعالجة، الموافقة، الإخطار بالاختراق، تعيين مسؤول حماية بيانات، نقل البيانات خارج الاتحاد.
لا يوجد مصدر رسمي مراجَع مرفق لهذه المهمة (ملف المعرفة لا يغطي GDPR نصاً): لذلك كل بند يحمل [يحتاج مراجعة محام أو جهة] ما لم يكن مبدأً عاماً مشهوراً فيُوسم [افتراض]. لا تذكر أرقام مواد من حفظك دون وسم [يحتاج مراجعة محام أو جهة].`,
  },
  {
    id: "pdpl-dpl-comparison",
    labelAr: "مقارنة مبدئية بين PDPL السعودي وDPL الإماراتي",
    knowledgeIds: ["pdpl-regs-direct-marketing"],
    instructionsAr: `اكتب مقارنة مبدئية بين قانون حماية البيانات السعودي (PDPL) وقانون حماية البيانات الإماراتي الاتحادي: النطاق الجغرافي، أساس المعالجة، حقوق الأفراد، نقل البيانات عبر الحدود، والجهات الرقابية.
ملف المعرفة المرافق يغطي مصر لا الخليج: قارن على مستوى المبادئ العامة فقط، ووسّم كل بند [يحتاج مراجعة محام أو جهة] لأن النصوص لم تُراجع من مصدر رسمي. لا تنسب أرقام مواد.`,
  },
  {
    id: "kyc-aml-draft",
    labelAr: "مسودة إجراءات KYC وAML لمراجعتها",
    knowledgeIds: [],
    instructionsAr: `اكتب مسودة إجراءات تحقق من الهوية (KYC) ومكافحة غسل الأموال (AML) لمنتج مالي ناشئ: مستويات التحقق، المستندات المطلوبة، فحص القوائم، حفظ السجلات، والإبلاغ عن المعاملات المشبوهة.
لا يوجد مصدر رسمي مرافق لهذا الطلب: كل بند يحمل [يحتاج مراجعة محام أو جهة]، واذكر صراحة أن متطلبات البنك المركزي المصري والجهات الرقابية تتغير وتحسمها الجهة لا هذه المسودة.`,
  },
  {
    id: "audit-docs-checklist",
    labelAr: "قائمة مستندات يحتاجها ملف التدقيق",
    knowledgeIds: ["itda-commercial-registry-guide", "gafi-incorporation-steps-docs", "eta-vat-registration-threshold"],
    instructionsAr: `اكتب قائمة المستندات التي يحتاجها ملف تدقيق أو فحص لشركة ناشئة مصرية: مستندات التأسيس والسجل التجاري والبطاقة الضريبية والعقود والسجلات المالية وسجلات الموافقات على البيانات.
كل بند: المستند، والجهة المصدرة، ومصدر المعلومة، ووسمه [من نص القانون] أو [افتراض] أو [يحتاج مراجعة محام أو جهة].`,
  },
];

/** Resolve a task and its grounding knowledge; unknown ids fall back to null so the caller asks. */
export function getComplianceTask(id: string): ComplianceTask | null {
  return COMPLIANCE_TASKS.find((t) => t.id === id) ?? null;
}

/** The knowledge excerpts the model may cite, verbatim from the reviewed file. */
export function knowledgeFor(task: ComplianceTask): string {
  const items = LEGAL_KNOWLEDGE.items.filter((i) => task.knowledgeIds.includes(i.id));
  if (items.length === 0) return "لا يوجد مصدر رسمي مراجع مرفق لهذه المهمة.";
  return items
    .map(
      (i) =>
        `— ${i.ruleAr}\n  المصدر: ${i.sourceTitle} (${i.sourceUrl})، رُوجع بتاريخ ${i.reviewedOn}، حالته: ${i.status}.`,
    )
    .join("\n");
}

/**
 * Maps a free-text question to a compliance task. Conservative on purpose:
 * only distinctive terms match, and anything ambiguous returns null so the
 * agent falls back to its general legal-analysis mode instead of guessing.
 */
const TASK_SIGNALS: ReadonlyArray<readonly [ComplianceTaskId, RegExp]> = [
  ["law151-checklist", /قانون\s*151|حماية البيانات (الشخصية )?المصر/],
  ["gdpr-checklist", /gdpr|أوروب|اوروب/i],
  ["pdpl-dpl-comparison", /pdpl|السعودي|الإماراتي|الاماراتي/i],
  ["privacy-policy-draft", /سياسة خصوصية|شروط استخدام|privacy policy|terms of (use|service)/i],
  ["kyc-aml-draft", /kyc|aml|غسل الأموال|التحقق من الهوية/i],
  ["audit-docs-checklist", /ملف التدقيق|مستندات.*تدقيق|audit/i],
];

export function inferComplianceTask(message: string): ComplianceTaskId | null {
  const m = message.trim();
  if (!m) return null;
  for (const [id, re] of TASK_SIGNALS) {
    if (re.test(m)) return id;
  }
  return null;
}

export function buildCompliancePrompt(input: {
  task: ComplianceTaskId;
  message: string;
  companyType?: string;
  jurisdiction?: string;
}): string | null {
  const task = getComplianceTask(input.task);
  if (!task) return null;
  return `المهمة: ${task.labelAr}
${task.instructionsAr}

القواعد الصارمة:
1. ابدأ بسطر: هذه مسودة استرشادية وليست استشارة قانونية، وتحتاج مراجعة محامٍ مرخص قبل أي اعتماد.
2. كل بند يحمل أحد الوسوم الثلاثة: [من نص القانون] أو [افتراض] أو [يحتاج مراجعة محام أو جهة]. لا بند بلا وسم.
3. اذكر المصدر بجانب ما أخذته من الملف المرافق، ولا تنسب للمصدر ما لم يرد فيه.
4. اختم بسطر: يراجع هذه المسودة محامٍ أو محاسب مرخص قبل أي تقديم لجهة رسمية.

المصادر المراجَعة المرفقة:
${knowledgeFor(task)}

طلب المؤسس: ${input.message}
نوع الكيان: ${input.companyType || "غير محدد"}
الاختصاص: ${input.jurisdiction || "مصر"}`;
}

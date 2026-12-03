/**
 * Arabic labels for the capability ids in the org hierarchy.
 *
 * The department pages rendered the raw ids ("process-optimization",
 * "customer-acquisition") on an Arabic page. The ids stay English because they
 * are data; what a founder reads is this map.
 *
 * `test/capability-labels.test.ts` fails when a capability in the hierarchy has
 * no label here, so a new one cannot reach the screen as English.
 */
export const CAPABILITY_LABELS: Record<string, string> = {
  "ai-implementation": "تنفيذ حلول الذكاء الاصطناعي",
  alerts: "التنبيهات",
  architecture: "هندسة الأنظمة",
  brand: "العلامة التجارية",
  campaigns: "الحملات التسويقية",
  "cash-flow": "التدفق النقدي",
  compensation: "التعويضات والرواتب",
  "competitor-analysis": "تحليل المنافسين",
  compliance: "الالتزام",
  content: "المحتوى",
  contracts: "العقود",
  crm: "إدارة علاقات العملاء",
  csat: "رضا العملاء",
  culture: "ثقافة الشركة",
  "customer-acquisition": "استقطاب العملاء",
  "customer-service": "خدمة العملاء",
  "data-privacy": "حماية البيانات",
  devops: "النشر والتشغيل",
  "digital-transformation": "التحول الرقمي",
  "dispute-resolution": "حل النزاعات",
  equity: "الأسهم والحصص",
  expansion: "التوسع",
  feedback: "التغذية الراجعة",
  "financial-analysis": "التحليل المالي",
  forecasting: "التوقعات المالية",
  growth: "النمو",
  investment: "الاستثمار",
  "investor-relations": "علاقات المستثمرين",
  ip: "الملكية الفكرية",
  "issue-resolution": "معالجة المشكلات",
  "knowledge-base": "قاعدة المعرفة",
  "lead-qualification": "تأهيل العملاء المحتملين",
  "market-research": "أبحاث السوق",
  observability: "المراقبة والتشخيص",
  okr: "الأهداف والنتائج (OKR)",
  "opportunity-identification": "اكتشاف الفرص",
  "org-design": "تصميم الهيكل التنظيمي",
  "paid-ads": "الإعلانات المدفوعة",
  performance: "الأداء",
  pipeline: "خط المبيعات",
  "process-optimization": "تحسين العمليات",
  quality: "الجودة",
  "quality-assurance": "ضمان الجودة",
  recruitment: "التوظيف",
  regulatory: "المتطلبات التنظيمية",
  "risk-management": "إدارة المخاطر",
  "sales-strategy": "استراتيجية المبيعات",
  security: "الأمن",
  seo: "الظهور في نتائج البحث",
  software: "تطوير البرمجيات",
  "strategic-planning": "التخطيط الاستراتيجي",
  tax: "الضرائب",
  training: "التدريب",
  valuation: "التقييم",
};

/** Label for a capability id, or null when nobody has written one yet. */
export function capabilityLabel(id: string): string | null {
  return CAPABILITY_LABELS[id] ?? null;
}

/** Labels for a list, skipping ids without one so the page never prints English. */
export function capabilityLabels(ids: readonly string[]): string[] {
  return ids.map((id) => CAPABILITY_LABELS[id]).filter((label): label is string => Boolean(label));
}

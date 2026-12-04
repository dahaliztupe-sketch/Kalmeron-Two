/**
 * Runtime Agent-Skills Registry
 * ------------------------------
 * يربط كلّ وكيل من وكلاء كلميرون بقائمة منتقاة من ملفّات `SKILL.md`
 * المُثبّتة تحت `.agents/skills/`.
 *
 * هذه المهارات تُحقن في system prompt تلقائياً عبر `instrumentAgent`،
 * وتُكمّل (لا تستبدل) المهارات المُتعلَّمة ذاتيّاً (LearnedSkill).
 *
 * المسارات نسبيّة من `.agents/skills/` ويجب أن تنتهي بـ `SKILL.md`.
 *
 * مفاتيح الخريطة هي أسماء الوكلاء كما تُمرَّر إلى `instrumentAgent(name, ...)`
 */

export type AgentName =
  // وكلاء المشاريع الأصليون
  | 'idea_validator'
  | 'plan_builder'
  | 'mistake_shield'
  | 'success_museum'
  | 'opportunity_radar'
  | 'cfo_agent'
  | 'legal_guide'
  | 'real_estate'
  | 'persona_generator'
  | 'interview_simulator'
  | 'insights_analyzer'
  | 'customer_support'
  | 'general_chat'
  // المجلس التنفيذي C-Suite
  | 'ceo_agent'
  | 'coo_agent'
  | 'cmo_agent'
  | 'cto_agent'
  | 'clo_agent'
  | 'chro_agent'
  | 'cso_agent'
  // الوكلاء المتخصصون التابعون
  | 'board_advisor'
  | 'marketing_strategist'
  | 'brand_builder'
  | 'competitor_intel'
  | 'market_researcher'
  | 'operations_manager'
  | 'sales_coach'
  | 'hiring_advisor'
  | 'expansion_planner'
  | 'investment_advisor'
  | 'forecaster'
  | 'code_interpreter'
  | 'compliance'
  | 'okr_agent'
  | 'digital_twin'
  // وكلاء الأقسام الذين كانوا بلا مهارات مُسجّلة (35 وكيلاً)
  | 'acquisition_strategist'
  | 'ads_manager'
  | 'budget_analyst'
  | 'cash_runway'
  | 'financial_modeling'
  | 'equity_manager'
  | 'valuation_expert'
  | 'lead_qualifier'
  | 'sales_pipeline'
  | 'pitch_deck'
  | 'sales_strategist'
  | 'content_creator'
  | 'seo_manager'
  | 'product_manager'
  | 'devops_engineer'
  | 'qa_manager'
  | 'contract_drafter'
  | 'contract_reviewer'
  | 'ip_protector'
  | 'data_privacy'
  | 'culture_expert'
  | 'performance_manager'
  | 'org_designer'
  | 'csat_analyst'
  | 'knowledge_builder'
  | 'ticket_manager'
  | 'wellbeing_coach'
  | 'wellbeing_coach_checkin'
  | 'cofounder_coach'
  | 'customer_discovery'
  | 'customer_discovery_script'
  | 'weekly_planner'
  | 'weekly_reviewer'
  | 'procurement_advisor'
  | 'arabic_copy_reviewer';

/** قائمة منتقاة لكلّ وكيل: أهمّ 3-5 مهارات تُحقن في system prompt. */
export const AGENT_SKILL_REGISTRY: Record<AgentName, string[]> = {

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // وكلاء المشاريع المتخصصون
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  // مُحلّل الأفكار: تقييم استراتيجي + اكتشاف منتج + تحدّي افتراضات
  idea_validator: [
    'kalmeron-seeds/idea-validator/SKILL.md',
    'c-level-advisor/ceo-advisor/SKILL.md',
    'product-skills/product-discovery/SKILL.md',
    'product-skills/product-strategist/SKILL.md',
    'c-level-advisor/executive-mentor/skills/challenge/SKILL.md',
    'c-level-advisor/executive-mentor/skills/stress-test/SKILL.md',
  ],

  // بنّاء خطة العمل: استراتيجيّة + ماليّة + مبيعات/إيرادات + توافق تنفيذيّ
  plan_builder: [
    'kalmeron-seeds/plan-builder/SKILL.md',
    'c-level-advisor/ceo-advisor/SKILL.md',
    'c-level-advisor/cfo-advisor/SKILL.md',
    'product-skills/product-strategist/SKILL.md',
    'business-growth-skills/revenue-operations/SKILL.md',
    'c-level-advisor/strategic-alignment/SKILL.md',
  ],

  // حارس الأخطاء: ما قبل الموت + قرارات صعبة + ضغط افتراضات
  mistake_shield: [
    'kalmeron-seeds/mistake-shield/SKILL.md',
    'c-level-advisor/executive-mentor/skills/challenge/SKILL.md',
    'c-level-advisor/executive-mentor/skills/stress-test/SKILL.md',
    'c-level-advisor/executive-mentor/skills/postmortem/SKILL.md',
    'c-level-advisor/executive-mentor/skills/hard-call/SKILL.md',
    'c-level-advisor/scenario-war-room/SKILL.md',
  ],

  // متحف النجاح: تشريح المنافسين + تحليل ما بعد الحدث
  success_museum: [
    'c-level-advisor/competitive-intel/SKILL.md',
    'product-skills/competitive-teardown/SKILL.md',
    'c-level-advisor/executive-mentor/skills/postmortem/SKILL.md',
  ],

  // رادار الفرص: مبيعات/RFP + توسّع دوليّ + استحواذ
  opportunity_radar: [
    'kalmeron-seeds/opportunity-radar/SKILL.md',
    'business-growth-skills/sales-engineer/SKILL.md',
    'c-level-advisor/intl-expansion/SKILL.md',
    'c-level-advisor/ma-playbook/SKILL.md',
  ],

  // المدير المالي: نمذجة + تحليل ماليّ + استثمار + SaaS metrics + stripe integration
  cfo_agent: [
    'kalmeron-seeds/cfo-egypt/SKILL.md',
    'c-level-advisor/cfo-advisor/SKILL.md',
    'finance-skills/financial-analyst/SKILL.md',
    'finance-skills/business-investment-advisor/SKILL.md',
    'finance-skills/saas-metrics-coach/SKILL.md',
    'stripe-integration/SKILL.md',
  ],

  // المرشد القانوني: عقود + خصوصيّة + تشريعات مصرية
  legal_guide: [
    'kalmeron-seeds/legal-egypt/SKILL.md',
    'business-growth-skills/contract-and-proposal-writer/SKILL.md',
    'c-level-advisor/ciso-advisor/SKILL.md',
  ],

  // خبير العقارات: استثمار + تحليل ماليّ
  real_estate: [
    'finance-skills/business-investment-advisor/SKILL.md',
    'finance-skills/financial-analyst/SKILL.md',
  ],

  // مولّد الشخصيّات: بحث UX + اكتشاف منتج
  persona_generator: [
    'product-skills/ux-researcher-designer/SKILL.md',
    'product-skills/product-discovery/SKILL.md',
  ],

  // محاكي المقابلات: بحث UX + اكتشاف منتج
  interview_simulator: [
    'product-skills/ux-researcher-designer/SKILL.md',
    'product-skills/product-discovery/SKILL.md',
  ],

  // محلّل الرؤى: تحليلات منتج + تلخيص بحوث
  insights_analyzer: [
    'product-skills/product-analytics/SKILL.md',
    'product-skills/research-summarizer/SKILL.md',
  ],

  // خدمة العملاء: نجاح العملاء (churn, health scoring)
  customer_support: [
    'business-growth-skills/customer-success-manager/SKILL.md',
  ],

  // المحادثة العامّة: خفيفة + مرشد تنفيذي عام + memory/token tools
  general_chat: [
    'c-level-advisor/chief-of-staff/SKILL.md',
    'token-optimization/SKILL.md',
    'memory-persistence/SKILL.md',
    'openwolf-memory/SKILL.md',
  ],

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // المجلس التنفيذي C-Suite — بذور معرفية مخصصة + مهارات خارجية
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  // المدير التنفيذي CEO
  ceo_agent: [
    'kalmeron-seeds/ceo-egypt/SKILL.md',
    'c-level-advisor/ceo-advisor/SKILL.md',
    'c-level-advisor/strategic-alignment/SKILL.md',
    'c-level-advisor/board-meeting/SKILL.md',
    'c-level-advisor/executive-mentor/skills/board-prep/SKILL.md',
    'c-level-advisor/internal-narrative/SKILL.md',
  ],

  // مدير العمليات COO
  coo_agent: [
    'kalmeron-seeds/coo-egypt/SKILL.md',
    'c-level-advisor/coo-advisor/SKILL.md',
    'c-level-advisor/company-os/SKILL.md',
    'c-level-advisor/org-health-diagnostic/SKILL.md',
    'c-level-advisor/change-management/SKILL.md',
  ],

  // مدير التسويق CMO
  cmo_agent: [
    'kalmeron-seeds/cmo-egypt/SKILL.md',
    'c-level-advisor/cmo-advisor/SKILL.md',
    'business-growth-skills/revenue-operations/SKILL.md',
    'product-skills/landing-page-generator/SKILL.md',
    'c-level-advisor/competitive-intel/SKILL.md',
  ],

  // مدير التقنية CTO — firebase + vercel + security + workflow + monitoring
  cto_agent: [
    'kalmeron-seeds/cto-egypt/SKILL.md',
    'c-level-advisor/cto-advisor/SKILL.md',
    'c-level-advisor/ciso-advisor/SKILL.md',
    'firebase-patterns/SKILL.md',
    'vercel-deployment/SKILL.md',
    'sast-orchestrator/SKILL.md',
    'sentry-monitoring/SKILL.md',
    'pro-workflow/SKILL.md',
    'verification-loops/SKILL.md',
  ],

  // المستشار القانوني CLO
  clo_agent: [
    'kalmeron-seeds/clo-egypt/SKILL.md',
    'business-growth-skills/contract-and-proposal-writer/SKILL.md',
    'c-level-advisor/ciso-advisor/SKILL.md',
  ],

  // مدير الموارد البشرية CHRO
  chro_agent: [
    'kalmeron-seeds/chro-egypt/SKILL.md',
    'c-level-advisor/chro-advisor/SKILL.md',
    'c-level-advisor/culture-architect/SKILL.md',
    'c-level-advisor/founder-coach/SKILL.md',
  ],

  // مدير الاستراتيجية CSO
  cso_agent: [
    'kalmeron-seeds/cso-egypt/SKILL.md',
    'c-level-advisor/intl-expansion/SKILL.md',
    'c-level-advisor/ma-playbook/SKILL.md',
    'c-level-advisor/scenario-war-room/SKILL.md',
    'c-level-advisor/competitive-intel/SKILL.md',
  ],

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // الوكلاء المتخصصون التابعون للأقسام
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  board_advisor: [
    'c-level-advisor/board-deck-builder/SKILL.md',
    'c-level-advisor/executive-mentor/skills/board-prep/SKILL.md',
    'c-level-advisor/decision-logger/SKILL.md',
    'c-level-advisor/internal-narrative/SKILL.md',
  ],

  marketing_strategist: [
    'c-level-advisor/cmo-advisor/SKILL.md',
    'business-growth-skills/revenue-operations/SKILL.md',
    'product-skills/product-strategist/SKILL.md',
    'c-level-advisor/competitive-intel/SKILL.md',
  ],

  brand_builder: [
    'c-level-advisor/cmo-advisor/SKILL.md',
    'c-level-advisor/internal-narrative/SKILL.md',
    'product-skills/landing-page-generator/SKILL.md',
  ],

  competitor_intel: [
    'c-level-advisor/competitive-intel/SKILL.md',
    'product-skills/competitive-teardown/SKILL.md',
    'business-growth-skills/sales-engineer/SKILL.md',
  ],

  market_researcher: [
    'product-skills/product-discovery/SKILL.md',
    'product-skills/product-analytics/SKILL.md',
    'product-skills/research-summarizer/SKILL.md',
  ],

  operations_manager: [
    'c-level-advisor/coo-advisor/SKILL.md',
    'c-level-advisor/company-os/SKILL.md',
    'c-level-advisor/change-management/SKILL.md',
  ],

  sales_coach: [
    'business-growth-skills/revenue-operations/SKILL.md',
    'business-growth-skills/sales-engineer/SKILL.md',
    'business-growth-skills/customer-success-manager/SKILL.md',
  ],

  hiring_advisor: [
    'c-level-advisor/chro-advisor/SKILL.md',
    'c-level-advisor/culture-architect/SKILL.md',
  ],

  expansion_planner: [
    'kalmeron-seeds/cso-egypt/SKILL.md',
    'c-level-advisor/intl-expansion/SKILL.md',
    'c-level-advisor/ma-playbook/SKILL.md',
    'c-level-advisor/scenario-war-room/SKILL.md',
  ],

  investment_advisor: [
    'finance-skills/business-investment-advisor/SKILL.md',
    'finance-skills/financial-analyst/SKILL.md',
    'c-level-advisor/cfo-advisor/SKILL.md',
  ],

  forecaster: [
    'finance-skills/financial-analyst/SKILL.md',
    'finance-skills/saas-metrics-coach/SKILL.md',
    'c-level-advisor/cfo-advisor/SKILL.md',
  ],

  code_interpreter: [
    'product-skills/product-analytics/SKILL.md',
    'product-skills/research-summarizer/SKILL.md',
    'parallelization/SKILL.md',
    'verification-loops/SKILL.md',
    'token-optimization/SKILL.md',
  ],

  // امتثال أمني: جميع الـ 13 SAST skill + CISO + عقود
  compliance: [
    'sast-orchestrator/SKILL.md',
    'sast-missing-auth/SKILL.md',
    'sast-idor/SKILL.md',
    'sast-sql-injection/SKILL.md',
    'sast-xss/SKILL.md',
    'sast-rce/SKILL.md',
    'sast-ssrf/SKILL.md',
    'sast-jwt/SKILL.md',
    'sast-path-traversal/SKILL.md',
    'sast-file-upload/SKILL.md',
    'sast-broken-auth/SKILL.md',
    'sast-graphql/SKILL.md',
    'sast-xxe/SKILL.md',
    'sast-ssti/SKILL.md',
    'c-level-advisor/ciso-advisor/SKILL.md',
    'business-growth-skills/contract-and-proposal-writer/SKILL.md',
  ],

  okr_agent: [
    'c-level-advisor/coo-advisor/SKILL.md',
    'c-level-advisor/company-os/SKILL.md',
    'c-level-advisor/strategic-alignment/SKILL.md',
    'pro-workflow/SKILL.md',
  ],

  digital_twin: [
    'c-level-advisor/cto-advisor/SKILL.md',
    'product-skills/product-analytics/SKILL.md',
    'sentry-monitoring/SKILL.md',
    'firebase-patterns/SKILL.md',
    'vercel-deployment/SKILL.md',
  ],

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // وكلاء الأقسام — كانوا يُستدعون بـ instrumentAgent بلا أيّ مهارة
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  acquisition_strategist: [
    'kalmeron-seeds/cmo-egypt/SKILL.md',
    'kalmeron-seeds/marketing-egypt/SKILL.md',
    'business-growth-skills/revenue-operations/SKILL.md',
    'product-skills/product-analytics/SKILL.md',
  ],
  ads_manager: [
    'kalmeron-seeds/marketing-egypt/SKILL.md',
    'kalmeron-seeds/cmo-egypt/SKILL.md',
    'c-level-advisor/cmo-advisor/SKILL.md',
    'product-skills/landing-page-generator/SKILL.md',
  ],
  budget_analyst: [
    'kalmeron-seeds/cfo-egypt/SKILL.md',
    'finance-skills/financial-analyst/SKILL.md',
    'c-level-advisor/cfo-advisor/SKILL.md',
  ],
  cash_runway: [
    'kalmeron-seeds/cfo-egypt/SKILL.md',
    'finance-skills/financial-analyst/SKILL.md',
    'c-level-advisor/scenario-war-room/SKILL.md',
  ],
  financial_modeling: [
    'kalmeron-seeds/cfo-egypt/SKILL.md',
    'finance-skills/financial-analyst/SKILL.md',
    'finance-skills/business-investment-advisor/SKILL.md',
    'c-level-advisor/cfo-advisor/SKILL.md',
  ],
  equity_manager: [
    'kalmeron-seeds/cfo-egypt/SKILL.md',
    'c-level-advisor/cfo-advisor/SKILL.md',
    'c-level-advisor/ma-playbook/SKILL.md',
    'finance-skills/business-investment-advisor/SKILL.md',
  ],
  valuation_expert: [
    'finance-skills/business-investment-advisor/SKILL.md',
    'finance-skills/financial-analyst/SKILL.md',
    'c-level-advisor/ma-playbook/SKILL.md',
  ],
  lead_qualifier: [
    'kalmeron-seeds/sales-egypt/SKILL.md',
    'business-growth-skills/sales-engineer/SKILL.md',
    'business-growth-skills/revenue-operations/SKILL.md',
  ],
  sales_pipeline: [
    'kalmeron-seeds/sales-egypt/SKILL.md',
    'business-growth-skills/revenue-operations/SKILL.md',
    'c-level-advisor/cro-advisor/SKILL.md',
  ],
  pitch_deck: [
    'c-level-advisor/board-deck-builder/SKILL.md',
    'business-growth-skills/contract-and-proposal-writer/SKILL.md',
    'kalmeron-seeds/sales-egypt/SKILL.md',
  ],
  sales_strategist: [
    'kalmeron-seeds/sales-egypt/SKILL.md',
    'c-level-advisor/cro-advisor/SKILL.md',
    'business-growth-skills/revenue-operations/SKILL.md',
  ],
  content_creator: [
    'kalmeron-seeds/marketing-egypt/SKILL.md',
    'kalmeron-seeds/cmo-egypt/SKILL.md',
    'product-skills/landing-page-generator/SKILL.md',
  ],
  seo_manager: [
    'kalmeron-seeds/marketing-egypt/SKILL.md',
    'product-skills/landing-page-generator/SKILL.md',
    'product-skills/product-analytics/SKILL.md',
  ],
  product_manager: [
    'product-skills/product-manager-toolkit/SKILL.md',
    'product-skills/roadmap-communicator/SKILL.md',
    'product-skills/agile-product-owner/SKILL.md',
    'c-level-advisor/cpo-advisor/SKILL.md',
  ],
  devops_engineer: [
    'kalmeron-seeds/tech-egypt/SKILL.md',
    'firebase-patterns/SKILL.md',
    'vercel-deployment/SKILL.md',
    'sentry-monitoring/SKILL.md',
  ],
  qa_manager: [
    'verification-loops/SKILL.md',
    'kalmeron-seeds/tech-egypt/SKILL.md',
    'product-skills/experiment-designer/SKILL.md',
  ],
  contract_drafter: [
    'kalmeron-seeds/legal-egypt/SKILL.md',
    'kalmeron-seeds/clo-egypt/SKILL.md',
    'business-growth-skills/contract-and-proposal-writer/SKILL.md',
  ],
  contract_reviewer: [
    'kalmeron-seeds/legal-egypt/SKILL.md',
    'kalmeron-seeds/clo-egypt/SKILL.md',
    'business-growth-skills/contract-and-proposal-writer/SKILL.md',
  ],
  ip_protector: [
    'kalmeron-seeds/legal-egypt/SKILL.md',
    'kalmeron-seeds/clo-egypt/SKILL.md',
  ],
  data_privacy: [
    'kalmeron-seeds/legal-egypt/SKILL.md',
    'kalmeron-seeds/clo-egypt/SKILL.md',
    'c-level-advisor/ciso-advisor/SKILL.md',
  ],
  culture_expert: [
    'kalmeron-seeds/chro-egypt/SKILL.md',
    'c-level-advisor/culture-architect/SKILL.md',
    'c-level-advisor/chro-advisor/SKILL.md',
  ],
  performance_manager: [
    'kalmeron-seeds/chro-egypt/SKILL.md',
    'c-level-advisor/chro-advisor/SKILL.md',
    'c-level-advisor/org-health-diagnostic/SKILL.md',
  ],
  org_designer: [
    'kalmeron-seeds/chro-egypt/SKILL.md',
    'c-level-advisor/chro-advisor/SKILL.md',
    'c-level-advisor/org-health-diagnostic/SKILL.md',
  ],
  csat_analyst: [
    'kalmeron-seeds/support-egypt/SKILL.md',
    'business-growth-skills/customer-success-manager/SKILL.md',
    'c-level-advisor/cs-onboard/SKILL.md',
  ],
  knowledge_builder: [
    'kalmeron-seeds/support-egypt/SKILL.md',
    'business-growth-skills/customer-success-manager/SKILL.md',
  ],
  ticket_manager: [
    'kalmeron-seeds/support-egypt/SKILL.md',
    'business-growth-skills/customer-success-manager/SKILL.md',
  ],
  wellbeing_coach: [
    'c-level-advisor/founder-coach/SKILL.md',
    'c-level-advisor/executive-mentor/skills/hard-call/SKILL.md',
  ],
  wellbeing_coach_checkin: [
    'c-level-advisor/founder-coach/SKILL.md',
    'c-level-advisor/executive-mentor/skills/hard-call/SKILL.md',
  ],
  cofounder_coach: [
    'c-level-advisor/founder-coach/SKILL.md',
    'c-level-advisor/change-management/SKILL.md',
    'c-level-advisor/executive-mentor/skills/hard-call/SKILL.md',
  ],
  customer_discovery: [
    'product-skills/product-discovery/SKILL.md',
    'product-skills/ux-researcher-designer/SKILL.md',
    'kalmeron-seeds/idea-validator/SKILL.md',
  ],
  customer_discovery_script: [
    'product-skills/product-discovery/SKILL.md',
    'product-skills/ux-researcher-designer/SKILL.md',
  ],
  weekly_planner: [
    'c-level-advisor/company-os/SKILL.md',
    'c-level-advisor/chief-of-staff/SKILL.md',
    'c-level-advisor/strategic-alignment/SKILL.md',
  ],
  weekly_reviewer: [
    'c-level-advisor/company-os/SKILL.md',
    'c-level-advisor/chief-of-staff/SKILL.md',
    'c-level-advisor/executive-mentor/skills/postmortem/SKILL.md',
  ],
  procurement_advisor: [
    'kalmeron-seeds/coo-egypt/SKILL.md',
    'c-level-advisor/coo-advisor/SKILL.md',
    'business-growth-skills/revenue-operations/SKILL.md',
  ],
  arabic_copy_reviewer: [
    'kalmeron-seeds/marketing-egypt/SKILL.md',
    'kalmeron-seeds/cmo-egypt/SKILL.md',
    'product-skills/landing-page-generator/SKILL.md',
  ],
};

/**
 * يرجع مسارات SKILL.md المُسجّلة لاسم وكيل معيّن (آمن لكلّ سلسلة).
 * يُرجع مصفوفة فارغة إذا لم يكن الوكيل مُسجّلاً.
 */
export function getRegisteredSkillPaths(agentName: string): string[] {
  return AGENT_SKILL_REGISTRY[agentName as AgentName] || [];
}

/**
 * Founder stage gate (gap-analysis P0-5).
 *
 * The company workspace already had `CompanyStage` (idea -> mature), but that
 * enum drives which departments a company gets, not what the founder should do
 * next. Nothing in the product said "you are here, and here is the number that
 * moves you to the next stage", so a validated plan ended with a step list and
 * no path.
 *
 * This module is that path: four stages, three tasks each, one numeric exit
 * criterion per stage, and each task points at a workflow that already exists in
 * the library. The numbers are targets, not benchmarks: every criterion carries
 * basis "needs_check" because no source says 12 interviews is right for every
 * business. The UI must show them as targets the founder sets, not as truth.
 */
import type { CompanyStage } from '@/src/lib/company-builder/types';

export type FounderStage = 'validate' | 'first_customer' | 'first_revenue' | 'growth';

export interface StageTask {
  action: string;
  days: number;
  /** A workflow in src/lib/workflows/library.ts that does this step, when one exists. */
  workflowId?: string;
}

export interface StageCriterion {
  text: string;
  /** The number that moves the founder on, and what it counts. */
  metric: 'interviews' | 'payingCustomers' | 'revenueMonths' | 'channelCustomers';
  target: number;
  unitAr: string;
  /** Always needs_check: these are targets, not measured benchmarks. */
  basis: 'needs_check';
}

export interface StageGate {
  id: FounderStage;
  labelAr: string;
  /** One sentence on what this stage is for. */
  purposeAr: string;
  exit: StageCriterion;
  tasks: StageTask[];
  next: FounderStage | null;
}

const GATES: Record<FounderStage, StageGate> = {
  validate: {
    id: 'validate',
    labelAr: 'التحقق',
    purposeAr: 'تتأكد أن المشكلة حقيقية وأن أحداً يدفع قبل أن تبني أي شيء.',
    exit: {
      text: 'مقابلات عملاء حقيقية مكتوبة، ومعيار إيقاف واضح. الرقم المستهدف مقترح، لا معيار صناعة.',
      metric: 'interviews',
      target: 12,
      unitAr: 'مقابلة',
      basis: 'needs_check',
    },
    tasks: [
      { action: 'اعمل 12 مقابلة عميل مسجّلة، واسأل عن آخر مرة دفعوا فيها لحل هذه المشكلة', days: 14, workflowId: 'customer-discovery' },
      { action: 'اكتب الفرضية في سطر واحد ومعيار الإيقاف: أي نتيجة تجعلك تتوقف', days: 2 },
      { action: 'راجع أكبر المخاطر التي قد تقتل المشروع قبل أن تصرف جنيهاً', days: 3, workflowId: 'risk-audit' },
    ],
    next: 'first_customer',
  },
  first_customer: {
    id: 'first_customer',
    labelAr: 'أول عميل',
    purposeAr: 'تبيع يدوياً لعميل واحد حقيقي، وتخدمه بنفسك، قبل أن تؤتمت أو توسّع.',
    exit: {
      text: 'عملاء دفعوا فعلاً مقابل خدمة واحدة ضيقة قدّمتها بنفسك. الرقم المستهدف مقترح.',
      metric: 'payingCustomers',
      target: 3,
      unitAr: 'عميل دافع',
      basis: 'needs_check',
    },
    tasks: [
      { action: 'اضغط العرض في خدمة واحدة ضيقة واكتب ما لا تشمله', days: 3 },
      { action: 'بِع يدوياً لثلاثة عملاء وسلّم الخدمة بنفسك', days: 21 },
      { action: 'اختبر السعر: هل يدفع العميل السعر المعلن بلا تخفيض؟', days: 7, workflowId: 'saas-pricing' },
    ],
    next: 'first_revenue',
  },
  first_revenue: {
    id: 'first_revenue',
    labelAr: 'أول إيراد متكرر',
    purposeAr: 'تحوّل البيع اليدوي إلى وحدة اقتصادية معروفة وسعر معلن وتحصيل فعلي.',
    exit: {
      text: 'إيراد محصَّل فعلاً، لا موعود، لثلاثة أشهر متتالية بسعر معلن. المدة مقترحة.',
      metric: 'revenueMonths',
      target: 3,
      unitAr: 'شهر بإيراد محصَّل',
      basis: 'needs_check',
    },
    tasks: [
      { action: 'احسب الوحدة الاقتصادية: تكلفة تقديم الخدمة مقابل السعر', days: 5, workflowId: 'financial-model-lean' },
      { action: 'انشر سعراً واحداً معلناً وأزِل التخفيضات الخاصة', days: 3 },
      { action: 'حصّل فعلياً عبر قناة دفع واحدة مناسبة للسوق المصري', days: 10 },
    ],
    next: 'growth',
  },
  growth: {
    id: 'growth',
    labelAr: 'النمو',
    purposeAr: 'تجد قناة واحدة تعمل بشكل متكرر، بدل أن تجرّب كل القنوات.',
    exit: {
      text: 'عملاء جدد من قناة واحدة متكررة، وليس من شبكتك الشخصية. الرقم المستهدف مقترح.',
      metric: 'channelCustomers',
      target: 20,
      unitAr: 'عميل من قناة واحدة',
      basis: 'needs_check',
    },
    tasks: [
      { action: 'اختر قناة واحدة واكتب سبب اختيارها وما تتوقعه منها', days: 2, workflowId: 'social-media-strategy' },
      { action: 'شغّل تجربة 30 يوماً على القناة وقِس التكلفة لكل عميل', days: 30 },
      { action: 'اكتب إجراءات التشغيل حتى لا تعتمد الخدمة عليك وحدك', days: 7, workflowId: 'ops-sop-builder' },
    ],
    next: null,
  },
};

export function founderStageGates(): StageGate[] {
  return [GATES.validate, GATES.first_customer, GATES.first_revenue, GATES.growth];
}

export function gateFor(stage: FounderStage): StageGate {
  return GATES[stage];
}

/** The intake question asks idea / prototype / customers; map it onto the path. */
export function stageFromIntake(stage?: string): FounderStage {
  const s = (stage ?? '').trim().toLowerCase();
  if (s === 'customers' || s === 'early' || s === 'growth') return 'first_revenue';
  if (s === 'prototype' || s === 'mvp') return 'first_customer';
  return 'validate';
}

/**
 * The bridge to the existing structure: the founder path is finer-grained than
 * `CompanyStage`, so the workspace keeps its own enum and this maps onto it.
 */
export function companyStageFor(stage: FounderStage): CompanyStage {
  switch (stage) {
    case 'validate':
      return 'idea';
    case 'first_customer':
      return 'mvp';
    case 'first_revenue':
      return 'early';
    case 'growth':
      return 'growth';
  }
}

export interface StageFacts {
  interviews?: number;
  payingCustomers?: number;
  revenueMonths?: number;
  channelCustomers?: number;
}

export interface StageProgress {
  current: StageGate;
  next: StageGate | null;
  /** True only when the founder's own numbers reach the target. */
  met: boolean;
  /** What is still missing, in Arabic, for the founder to read. */
  unmet: string[];
}

/**
 * Where the founder stands. With no numbers supplied, nothing is claimed: the
 * criterion is shown as unmet and the founder is told what to record.
 */
export function stageProgress(stage: FounderStage, facts: StageFacts = {}): StageProgress {
  const current = gateFor(stage);
  const next = current.next ? gateFor(current.next) : null;
  const value = facts[current.exit.metric];
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return {
      current,
      next,
      met: false,
      unmet: [`لم تُسجّل أرقام هذه المرحلة بعد. المطلوب: ${current.exit.target} ${current.exit.unitAr}.`],
    };
  }
  const met = value >= current.exit.target;
  return {
    current,
    next,
    met,
    unmet: met ? [] : [`متبقٍ ${current.exit.target - value} ${current.exit.unitAr} للوصول إلى شرط الخروج.`],
  };
}

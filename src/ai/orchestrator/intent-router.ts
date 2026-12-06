/**
 * توجيه نية الرسالة إلى وكيل واحد — قرار واحد، مُسجَّل، ومتكرر.
 *
 * المشكلة التي يحلها هذا الملف: نفس السؤال كان يذهب إلى financial_modeling_node
 * في تشغيل وإلى cfo_agent_node في التشغيل التالي. السبب ثلاثة أشياء معاً:
 *   1. الطلب كان نصاً حراً ("أجب بالكلمة المفتاحية وحدها")، والقراءة كانت
 *      `validIntents.find(i => cleaned.includes(i))` — أي أن أول اسم يظهر في
 *      النص يفوز، لا أفضل تصنيف.
 *   2. لم يكن هناك أي تعامل مع التقارب: تصنيفان بفارق 0.01 كان يُحسم عشوائياً
 *      بحسب ترتيب الكلمات في الرد.
 *   3. لم يكن هناك مسار حتمي عند رد غير قابل للتحليل سوى "GENERAL_CHAT".
 *
 * الآن: نداء واحد بـ structured output يعيد مرشّحين بدرجات، ثم قرار حتمي في
 * الكود (decideIntent) بقاعدة معلنة للتقارب، ثم fallback حتمي بالكلمات المفتاحية.
 * كل قرار يُسجَّل بسطر واحد: النية، العقدة، السبب، والمصدر.
 */
import { z } from 'zod';
import { MODELS } from '@/src/lib/gemini';
import { safeGenerateObject, PromptInjectionBlockedError } from '@/src/lib/llm/gateway';
import { logger } from '@/src/lib/logger';

export interface IntentSpec {
  intent: string;
  /** الطبقة تحدد أولوية الحسم عند التقارب: الأخص أولاً. */
  tier: 'project' | 'specialist' | 'executive' | 'general';
  when: string;
  node: string;
}

/**
 * كتالوج النوايا. هو المصدر الوحيد للأسماء، للعقد، وللبرومبت معاً، حتى لا
 * تتباعد الثلاثة مع الوقت.
 */
export const INTENT_CATALOG: IntentSpec[] = [
  { intent: 'IDEA_VALIDATOR', tier: 'project', node: 'idea_validator_node', when: 'يطلب تقييم فكرة مشروع أو تحليل SWOT.' },
  { intent: 'PLAN_BUILDER', tier: 'project', node: 'plan_builder_node', when: 'يطلب خطة عمل أو Business Plan أو دراسة جدوى أو خطوات تنفيذية.' },
  { intent: 'MISTAKE_SHIELD', tier: 'project', node: 'mistake_shield_node', when: 'يسأل عن أخطاء محتملة أو غلطات شائعة يقع فيها المؤسسون أو تحذيرات أو مخاطر — حتى لو كانت في مجال قانوني أو مالي.' },
  { intent: 'SUCCESS_MUSEUM', tier: 'project', node: 'success_museum_node', when: 'يسأل عن قصص نجاح شركات أو كيف نجحت شركة معينة.' },
  { intent: 'OPPORTUNITY_RADAR', tier: 'project', node: 'opportunity_radar_node', when: 'يسأل عن منح، مسابقات، تمويل، أو هاكاثونات.' },
  { intent: 'CFO_AGENT', tier: 'project', node: 'cfo_agent_node', when: 'يسأل عن التدفق النقدي، الضرائب، الرواتب، التأمينات، أو توقعات مالية عامة.' },
  { intent: 'LEGAL_GUIDE', tier: 'project', node: 'legal_guide_node', when: 'يسأل عن تأسيس شركة، عقود، أو تشريعات مصرية.' },
  { intent: 'REAL_ESTATE', tier: 'project', node: 'real_estate_node', when: 'يسأل عن عقارات استثمارية أو حساب ROI أو صفقات عقارية.' },
  { intent: 'ADMIN', tier: 'project', node: 'admin_node', when: 'يسأل عن مراقبة النظام، سجلات، أو لوحة الإدارة.' },

  { intent: 'COMPETITOR_INTEL', tier: 'specialist', node: 'competitor_intel_node', when: 'يسأل عن المنافسين، تحليل المنافسة، مقارنة الشركات، أو نقاط قوة وضعف المنافسين.' },
  { intent: 'WELLBEING_COACH', tier: 'specialist', node: 'wellbeing_coach_node', when: 'يتحدث عن ضغوط العمل، الإرهاق، التوازن بين العمل والحياة، الصحة النفسية، أو الرفاه الشخصي.' },
  { intent: 'SALES_COACH', tier: 'specialist', node: 'sales_coach_node', when: 'يسأل عن تقنيات البيع، إقناع العملاء، التعامل مع الاعتراضات، أو تحسين معدل الإغلاق.' },
  { intent: 'CONTENT_CREATOR', tier: 'specialist', node: 'content_creator_node', when: 'يطلب كتابة محتوى، منشورات سوشيال ميديا، مقالات، سكريبت فيديو، أو نصوص إعلانية.' },
  { intent: 'FINANCIAL_MODELING', tier: 'specialist', node: 'financial_modeling_node', when: 'يطلب نموذج DCF، unit economics، LTV/CAC، three-statement model، أو تقييم الشركة (Valuation).' },
  { intent: 'PITCH_DECK', tier: 'specialist', node: 'pitch_deck_node', when: 'يطلب إنشاء Pitch Deck، عرض استثماري، شرائح للمستثمرين، أو تجهيز عرض لجولة تمويل.' },
  { intent: 'PRODUCT_MANAGER', tier: 'specialist', node: 'product_manager_node', when: 'يسأل عن PRD، User Stories، roadmap المنتج، أولويات الميزات (RICE)، أو مؤشرات المنتج.' },
  { intent: 'HIRING_ADVISOR', tier: 'specialist', node: 'hiring_advisor_node', when: 'يسأل عن توظيف، استراتيجية التعيين، وصف وظيفي، مقابلات العمل، أو بناء الفريق.' },

  { intent: 'CEO_AGENT', tier: 'executive', node: 'ceo_agent_node', when: 'يطلب رأي الرئيس التنفيذي، قراراً استراتيجياً شاملاً يمسّ الشركة ككل، أو يسأل عن رؤية القيادة العليا.' },
  { intent: 'COO_AGENT', tier: 'executive', node: 'coo_agent_node', when: 'يسأل عن تحسين العمليات، الكفاءة التشغيلية، OKRs، تنظيم سير العمل، أو قياس الأداء.' },
  { intent: 'CMO_AGENT', tier: 'executive', node: 'cmo_agent_node', when: 'يسأل عن استراتيجية التسويق الشاملة، بناء العلامة التجارية، النمو، أو حملات التسويق الرقمي.' },
  { intent: 'CTO_AGENT', tier: 'executive', node: 'cto_agent_node', when: 'يسأل عن التحول الرقمي، اختيار التقنيات المناسبة، البنية التحتية، أو تطبيق الذكاء الاصطناعي.' },
  { intent: 'CLO_AGENT', tier: 'executive', node: 'clo_agent_node', when: 'يسأل عن الحوكمة القانونية، الامتثال التنظيمي الاستراتيجي، أو المخاطر القانونية على مستوى المنظمة.' },
  { intent: 'CHRO_AGENT', tier: 'executive', node: 'chro_agent_node', when: 'يسأل عن استراتيجية الموارد البشرية، بناء الفريق القيادي، أو الثقافة المؤسسية.' },
  { intent: 'CSO_AGENT', tier: 'executive', node: 'cso_agent_node', when: 'يسأل عن التوسع الاستراتيجي بعيد المدى، الاستحواذ، أو بناء رؤية الأعمال للمستقبل.' },

  { intent: 'GENERAL_CHAT', tier: 'general', node: 'general_chat_node', when: 'أي سؤال عام أو دردشة لا تقع تحت التخصصات أعلاه.' },
];

export const INTENT_NAMES = INTENT_CATALOG.map((s) => s.intent) as [string, ...string[]];

const TIER_ORDER: Record<IntentSpec['tier'], number> = {
  specialist: 0,
  project: 1,
  executive: 2,
  general: 3,
};

const SPEC_BY_INTENT = new Map(INTENT_CATALOG.map((s) => [s.intent, s]));

export function nodeForIntent(intent: string): string {
  return SPEC_BY_INTENT.get(intent)?.node ?? 'general_chat_node';
}

/** فرق الثقة الذي نعتبره تقارباً. أقل من ذلك لا يعني أن النموذج حسم. */
export const AMBIGUITY_MARGIN = 0.12;
/** تحت هذا الحد لا نثق بالتصنيف ونعود للدردشة العامة. */
export const MIN_CONFIDENCE = 0.35;
/** بذرة ثابتة + حرارة صفر: نفس الإدخال يميل لنفس المرشّحين. */
export const ROUTER_SEED = 20261206;

export const IntentCandidatesSchema = z.object({
  candidates: z
    .array(
      z.object({
        intent: z.enum(INTENT_NAMES),
        confidence: z.number().min(0).max(1),
      }),
    )
    .min(1)
    .max(3),
  reason: z.string().max(240),
});

export type IntentCandidates = z.infer<typeof IntentCandidatesSchema>;

export interface IntentRoute {
  intent: string;
  node: string;
  /** model = قرار من مرشّحي النموذج، heuristic = fallback حتمي بالكلمات المفتاحية. */
  source: 'model' | 'heuristic';
  reason: string;
  candidates: Array<{ intent: string; confidence: number }>;
}

function priorityOf(intent: string): number {
  const spec = SPEC_BY_INTENT.get(intent);
  if (!spec) return 99;
  return TIER_ORDER[spec.tier] * 100 + INTENT_CATALOG.findIndex((s) => s.intent === intent);
}

/**
 * القرار الحتمي: نفس المرشّحين يعطون دائماً نفس العقدة.
 *
 * قاعدة التقارب المعلنة: إذا كان الفارق بين الأعلى والثاني أقل من
 * AMBIGUITY_MARGIN نختار الأكثر تخصصاً (specialist ثم project ثم executive ثم
 * general)، وعند التساوي داخل نفس الطبقة نأخذ ترتيب الكتالوج. السبب يُكتب في
 * السطر المسجَّل، فلا يُخفى الحسم.
 */
export function decideIntent(input: {
  candidates: Array<{ intent: string; confidence: number }>;
  modelReason?: string;
}): IntentRoute {
  const valid = input.candidates
    .filter((c) => SPEC_BY_INTENT.has(c.intent))
    .map((c) => ({ intent: c.intent, confidence: Number.isFinite(c.confidence) ? Math.min(1, Math.max(0, c.confidence)) : 0 }))
    .sort((a, b) => b.confidence - a.confidence || priorityOf(a.intent) - priorityOf(b.intent));

  if (valid.length === 0) {
    return {
      intent: 'GENERAL_CHAT',
      node: nodeForIntent('GENERAL_CHAT'),
      source: 'model',
      reason: 'no valid candidate returned; defaulted to GENERAL_CHAT',
      candidates: [],
    };
  }

  const top = valid[0];
  const runnerUp = valid[1];
  const tied = valid.filter((c) => top.confidence - c.confidence < AMBIGUITY_MARGIN);
  let chosen = top;
  let reason: string;

  // أرضية الثقة أولاً: إذا كان أفضل مرشّح ضعيفاً في الأصل فالتقارب بين ضعيفين
  // لا يعنينا — الافتراضي هو الدردشة العامة، لا اختيار الأكثر تخصصاً.
  if (top.confidence < MIN_CONFIDENCE) {
    return {
      intent: 'GENERAL_CHAT',
      node: nodeForIntent('GENERAL_CHAT'),
      source: 'model',
      reason: `low confidence: best candidate ${top.intent}=${top.confidence.toFixed(2)} below ${MIN_CONFIDENCE}; defaulted to GENERAL_CHAT`,
      candidates: valid,
    };
  } else if (tied.length > 1) {
    chosen = [...tied].sort((a, b) => priorityOf(a.intent) - priorityOf(b.intent))[0];
    reason = `ambiguous: ${tied.map((c) => `${c.intent}=${c.confidence.toFixed(2)}`).join(' vs ')} within ${AMBIGUITY_MARGIN}; priority rule picks the more specific ${chosen.intent}`;
  } else {
    reason = `clear winner: ${top.intent}=${top.confidence.toFixed(2)}${runnerUp ? `, next ${runnerUp.intent}=${runnerUp.confidence.toFixed(2)}` : ''}`;
  }

  if (input.modelReason) reason += ` | model: ${input.modelReason.slice(0, 160)}`;

  return {
    intent: chosen.intent,
    node: nodeForIntent(chosen.intent),
    source: 'model',
    reason,
    candidates: valid,
  };
}

/**
 * Fallback حتمي عند فشل النموذج أو رد غير قابل للتحليل. لا يعتمد على أي حالة
 * خارجية: نفس الرسالة تعطي نفس النية دائماً. الترتيب مقصود — الوكلاء
 * المتخصصون قبل العامة حتى لا تبتلع كلمة واحدة مثل "شركة" السؤال كله.
 */
export function heuristicIntent(message: string): string {
  const m = (message || '').toLowerCase();
  // C-Suite Executive Agents
  if (/(رئيس\s+تنفيذي|ceo|قرار\s+استراتيجي\s+كبير|رؤية\s+الشركة|قيادة\s+عليا)/i.test(m)) return 'CEO_AGENT';
  if (/(عمليات\s+تشغيلية|coo|okr|كفاءة\s+تشغيلية|سير\s+العمل|قياس\s+الأداء)/i.test(m)) return 'COO_AGENT';
  if (/(استراتيجية\s+تسويق|cmo|علامة\s+تجارية|نمو\s+الشركة|حملة\s+تسويق|تسويق\s+رقمي)/i.test(m)) return 'CMO_AGENT';
  if (/(تحول\s+رقمي|cto|تقنية\s+مناسبة|بنية\s+تحتية\s+تقنية|ذكاء\s+اصطناعي\s+للشركة)/i.test(m)) return 'CTO_AGENT';
  if (/(حوكمة\s+قانونية|clo|امتثال\s+تنظيمي|مخاطر\s+قانونية\s+استراتيجية)/i.test(m)) return 'CLO_AGENT';
  if (/(موارد\s+بشرية\s+استراتيجية|chro|فريق\s+قيادي|ثقافة\s+مؤسسية|استقطاب\s+مواهب)/i.test(m)) return 'CHRO_AGENT';
  if (/(توسع\s+استراتيجي|cso|استحواذ|اندماج|رؤية\s+مستقبلية|فرص\s+استراتيجية)/i.test(m)) return 'CSO_AGENT';
  // ── وكلاء التخصص العميق أولاً (أكثر دقة) ───────────────────────────
  if (/(dcf|unit\s+economics|ltv|cac|three\s+statement|valuation|تقييم\s+الشركة|نموذج\s+مالي|payback\s+period|magic\s+number)/i.test(m)) return 'FINANCIAL_MODELING';
  if (/(pitch\s+deck|عرض\s+استثماري|شرائح\s+للمستثمرين|investor\s+presentation|جولة\s+تمويل|seed\s+round)/i.test(m)) return 'PITCH_DECK';
  if (/(prd|user\s+stories|roadmap\s+المنتج|أولويات\s+ميزات|rice|north\s+star|product\s+manager|مدير\s+منتج)/i.test(m)) return 'PRODUCT_MANAGER';
  if (/(منافس|منافسين|تحليل\s+المنافس|competitor|مقارنة\s+شركات|نقاط\s+قوة\s+المنافس)/i.test(m)) return 'COMPETITOR_INTEL';
  if (/(ضغط\s+العمل|إرهاق|burnout|توازن|صحة\s+نفسية|رفاه|wellbeing|اكتئاب|قلق|تعب)/i.test(m)) return 'WELLBEING_COACH';
  if (/(مبيعات|بيع|إقناع\s+العميل|اعتراض|إغلاق\s+الصفقة|sales\s+pitch|cold\s+call|conversion)/i.test(m)) return 'SALES_COACH';
  if (/(اكتب\s+محتوى|منشور\s+سوشيال|فيديو\s+سكريبت|content\s+creator|hashtag|caption|thread\s+تويتر)/i.test(m)) return 'CONTENT_CREATOR';
  if (/(توظيف|تعيين|وصف\s+وظيفي|مقابلة\s+عمل|hiring|recruitment|job\s+description|بناء\s+الفريق)/i.test(m)) return 'HIRING_ADVISOR';
  // ── الوكلاء العامة (أوسع نطاقاً — تأتي بعد المتخصصة) ────────────────
  if (/(مال(ي|ية)?|cash[\s-]?flow|تدفق\s+نقدي|توقعات\s+مالية|breakeven|نقطة\s+التعادل|cfo|الفلوس|إيرادات|تكاليف|ضريب|ضراي?ب|tax|تأمين(ات)?|insurance|راتب|اجر|مرتب|payroll|صافي|اجمالي\s*تكلفة)/i.test(m)) return 'CFO_AGENT';
  if (/(قانون|عقد|تأسيس\s+شركة|تشريع|legal|محام)/i.test(m)) return 'LEGAL_GUIDE';
  if (/(عقار|إيجار|شقة|أرض|roi|عائد\s+الاستثمار|real\s*estate)/i.test(m)) return 'REAL_ESTATE';
  if (/(منحة|مسابقة|تمويل|هاكاثون|grant|funding)/i.test(m)) return 'OPPORTUNITY_RADAR';
  if (/(قصة\s+نجاح|كيف\s+نجحت|success|case\s+study|متحف)/i.test(m)) return 'SUCCESS_MUSEUM';
  if (/(خطأ|أخطاء|تحذير|مخاطر|risk|warning)/i.test(m)) return 'MISTAKE_SHIELD';
  if (/(خطة|business\s*plan|خطوات\s+تنفيذ|دراسة\s+جدوى|جدوى)/i.test(m)) return 'PLAN_BUILDER';
  if (/(فكرة|swot|تقييم\s+فكرة|validate)/i.test(m)) return 'IDEA_VALIDATOR';
  return 'GENERAL_CHAT';
}

const INTENT_SYSTEM_PROMPT = `أنت الموجّه (Router) لمنصة كلميرون. مهمتك: تصنيف نية رسالة المستخدم إلى نية واحدة من الكتالوج التالي، وإرجاع JSON منظّم فقط — لا نص حر ولا شرح خارج الحقول المطلوبة.

${INTENT_CATALOG.map((s) => `- ${s.intent}: ${s.when}`).join('\n')}

قواعد الإخراج:
1. candidates: من 1 إلى 3 مرشّحين مرتّبين، كل واحد بمعرّف من الكتالوج أعلاه وثقة بين 0 و 1. الثقة تعني "كم أنا متأكد أن هذه النية هي المقصودة"، لا "كم السؤال مهم".
2. إذا كان السؤال يقع بين نيتين بشكل حقيقي، أعطِ الاثنتين بثقتين متقاربتين — لا تختر واحدة لتُرضي الشكل. الكود هو من يحسم التقارب بقاعدة معلنة.
3. لا تخترع معرّفات خارج الكتالوج.
4. reason: جملة قصيرة (أقل من 20 كلمة) تشرح الإشارة التي بنيت عليها.`;

/**
 * شكل دالة التوليد التي نحتاجها فقط — يسمح بحقن بديل في الاختبار بلا شبكة.
 */
export type RouterGenerator = (
  args: Record<string, unknown>,
  ctx: Record<string, unknown>,
) => Promise<{ result: { object: unknown } }>;

/**
 * نداء واحد، structured output، ثم قرار حتمي.
 *
 * `deps.generate` موجود للاختبار: نفس المدخلات مع نفس المخرجات يجب أن تعطي
 * نفس العقدة، ويجب أن يكون ذلك قابلاً لإثباته بلا شبكة.
 */
export async function routeIntent(
  input: { message: string; uiContext?: unknown; userId?: string },
  deps: { generate?: RouterGenerator } = {},
): Promise<IntentRoute> {
  const generate: RouterGenerator = deps.generate ?? (safeGenerateObject as unknown as RouterGenerator);
  const message = input.message || '';

  try {
    const { result } = await generate(
      {
        model: MODELS.LITE,
        system: INTENT_SYSTEM_PROMPT,
        prompt: `سياق الواجهة: ${JSON.stringify(input.uiContext || {})}\nرسالة المستخدم: ${message}`,
        schema: IntentCandidatesSchema,
        temperature: 0,
        seed: ROUTER_SEED,
        // الراوتر أكثر نداء يستهلك الحصة؛ retries هنا تُضاعف مشكلة 429.
        maxRetries: 0,
      },
      {
        agent: 'router',
        userId: input.userId,
        softCostBudgetUsd: 0.005,
        timeoutMs: 8_000,
        budgetMs: 10_000,
      },
    );
    const parsed = IntentCandidatesSchema.safeParse(result.object);
    if (!parsed.success) {
      return heuristicRoute(message, 'model output failed schema validation');
    }
    return decideIntent({ candidates: parsed.data.candidates, modelReason: parsed.data.reason });
  } catch (error) {
    // حقن الأوامر ليس فشلاً تقنياً: لا نُكمل التصنيف، نتركه للطبقة الأعلى.
    if (error instanceof PromptInjectionBlockedError) throw error;
    const detail = error instanceof Error ? error.message : String(error);
    return heuristicRoute(message, `router model failed: ${detail.slice(0, 120)}`);
  }
}

function heuristicRoute(message: string, why: string): IntentRoute {
  const intent = heuristicIntent(message);
  return {
    intent,
    node: nodeForIntent(intent),
    source: 'heuristic',
    reason: `${why}; deterministic keyword fallback chose ${intent}`,
    candidates: [],
  };
}

/** سطر واحد لكل قرار توجيه: النية والعقدة والسبب والمصدر. */
export function logIntentRoute(route: IntentRoute, extra: { userId?: string; messageLength?: number } = {}): void {
  logger.info({
    msg: 'intent_routed',
    intent: route.intent,
    node: route.node,
    source: route.source,
    reason: route.reason,
    candidates: route.candidates.map((c) => `${c.intent}:${c.confidence.toFixed(2)}`).join(','),
    userId: extra.userId || 'guest',
    messageLength: extra.messageLength ?? 0,
  });
}

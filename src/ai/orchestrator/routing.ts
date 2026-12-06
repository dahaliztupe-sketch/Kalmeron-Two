/**
 * توجيه الدور: جواب مباشر أم مجلس؟
 *
 * التصنيف هنا heuristic صريح، لا استدعاء نموذج. استبدال استدعاء نموذج مهدور
 * باستدعاء آخر ليس تحسيناً. كل قرار يُسجَّل مع الإشارة التي حسمته، حتى يكون
 * التوجيه الخاطئ مرئياً في السجل لا محسوساً فقط.
 */

export type TurnRoute = 'direct' | 'council';

export interface RouteDecision {
  route: TurnRoute;
  /** الإشارة التي حسمت القرار — تُسجَّل كما هي. */
  signal: string;
  /** شرح قصير للقارئ البشري. */
  reason: string;
}

export type RouteOverride = 'auto' | 'council' | 'direct';

/** عبارات تطلب تعدد وجهات النظر أو خطة أو مقارنة — مكان المجلس. */
const COUNCIL_SIGNALS: Array<{ id: string; pattern: RegExp }> = [
  { id: 'comparison', pattern: /(مقارنة|قارن|مقابل|الفرق بين|\bvs\b|\bcompare\b|\bversus\b)/i },
  { id: 'plan', pattern: /(خطة|خطط|خطوات|خارطة طريق|roadmap|\bplan\b|\bsteps\b)/i },
  { id: 'tradeoff', pattern: /(مفاضلة|مقايضة|trade-?off|أيهما أفضل|ايهما افضل|\bwhich is better\b)/i },
  { id: 'options', pattern: /(خيارات|بدائل|options?|alternatives?)/i },
  { id: 'decision', pattern: /(أقرر|اقرر|قرار|should i\b|هل أبدأ|هل ابدأ|\bdecide\b)/i },
  { id: 'strategy', pattern: /(استراتيجية|إستراتيجية|strategy|تحليل السوق|market analysis)/i },
  { id: 'document', pattern: /(مستند|تقرير|عرض تقديمي|document|report|deck)/i },
];

/** تحية أو سؤال قصير مباشر — لا شيء فيه يحتاج مجلساً. */
const GREETING = /^(السلام عليكم|مرحبا|مرحباً|أهلاً|اهلا|هاي|hi|hello|hey|صباح الخير|مساء الخير)[\s!.،؟?]*$/i;

function normalize(message: string): string {
  return (message || '').trim();
}

/** بنية الرسالة: أسطر أو نقاط أو قائمة مرقمة = طلب منظم غالباً. */
function looksStructured(text: string): boolean {
  if (/\n\s*[-*•]\s+/.test(text)) return true;
  if (/\n\s*\d+[.)]\s+/.test(text)) return true;
  return (text.match(/\n/g) || []).length >= 2;
}

export function classifyTurnRoute(input: {
  message: string;
  hasUiContext?: boolean;
  override?: RouteOverride;
}): RouteDecision {
  const override = input.override ?? 'auto';
  if (override === 'council') {
    return { route: 'council', signal: 'override', reason: 'forced by KALMERON_ROUTING=council' };
  }
  if (override === 'direct') {
    return { route: 'direct', signal: 'override', reason: 'forced by KALMERON_ROUTING=direct' };
  }

  const text = normalize(input.message);
  if (!text) {
    return { route: 'direct', signal: 'empty', reason: 'nothing to answer' };
  }
  if (GREETING.test(text)) {
    return { route: 'direct', signal: 'greeting', reason: 'greeting needs no council' };
  }
  for (const { id, pattern } of COUNCIL_SIGNALS) {
    if (pattern.test(text)) {
      return { route: 'council', signal: id, reason: `matched ${id}` };
    }
  }
  if (looksStructured(text)) {
    return { route: 'council', signal: 'structured', reason: 'multi-line or list-shaped request' };
  }
  if (text.length > 280) {
    return { route: 'council', signal: 'long', reason: 'long request' };
  }
  return {
    route: 'direct',
    signal: input.hasUiContext ? 'short_with_context' : 'short',
    reason: 'short request with no council signal',
  };
}

/** القراءة من البيئة، مع قيمة افتراضية آمنة. */
export function routingOverrideFromEnv(env: NodeJS.ProcessEnv = process.env): RouteOverride {
  const raw = (env.KALMERON_ROUTING || '').trim().toLowerCase();
  if (raw === 'council' || raw === 'direct') return raw;
  return 'auto';
}

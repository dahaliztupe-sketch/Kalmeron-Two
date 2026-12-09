import {
  AgentFailureError,
  classifyCouncilOutcome,
  classifyDirectOutcome,
} from '@/src/ai/panel/outcome';
import { StateGraph, Annotation, MemorySaver, END } from '@langchain/langgraph';
import { BaseMessage, HumanMessage, AIMessage } from '@langchain/core/messages';
import { MODELS } from '@/src/lib/gemini';
import { validateIdea } from '@/src/agents/idea-validator/agent';
import { buildBusinessPlanStream } from '@/src/agents/plan-builder/agent';
import { getProactiveWarnings } from '@/src/agents/mistake-shield/agent';
import { getPersonalizedOpportunities } from '@/src/agents/opportunity-radar/agent';
import { analyzeCompany } from '@/src/agents/success-museum/agent';
import { cfoAgentAction } from '@/src/ai/agents/cfo-agent/agent';
import { legalGuideAction } from '@/src/ai/agents/legal-guide/agent';
import { safeGenerateText, PromptInjectionBlockedError } from '@/src/lib/llm/gateway';
import { classifyTurnRoute, routingOverrideFromEnv } from '@/src/ai/orchestrator/routing';
import { routeIntent, logIntentRoute, type IntentRoute } from '@/src/ai/orchestrator/intent-router';
import { rateLimitAgent } from '@/src/lib/security/rate-limit';
import { createThreadRetention } from '@/src/lib/chat/thread-retention';
import { runCouncilSafe } from '@/src/ai/panel';
import { judgeDraft, judgeOverall, REFLEXION_ENABLED } from '@/src/ai/panel/judge';
import { councilEnabled } from '@/src/lib/llm/turn-budget';
import {
  extractFinanceQuery,
  calcIncomeTax,
  calcSocialInsurance,
  calcTotalCost,
  formatFinanceResultMarkdown,
} from '@/src/ai/agents/cfo-agent/egypt-calc-tool';
import {
  getFounderProfile,
  mergeFounderProfile,
  renderProfileContext,
  extractProfilePatchLLM,
} from '@/src/ai/memory/founder-profile';
import { ceoAgentAction } from '@/src/ai/agents/ceo/agent';
import { cooAgentAction } from '@/src/ai/agents/coo/agent';
import { cmoAgentAction } from '@/src/ai/agents/cmo/agent';
import { ctoAgentAction } from '@/src/ai/agents/cto/agent';
import { cloAgentAction } from '@/src/ai/agents/clo/agent';
import { chroAgentAction } from '@/src/ai/agents/chro/agent';
import { csoAgentAction } from '@/src/ai/agents/cso/agent';
import { competitorIntelAction } from '@/src/ai/agents/competitor-intel/agent';
import { quickCheckInAction } from '@/src/ai/agents/wellbeing-coach/agent';
import { salesCoachAction } from '@/src/ai/agents/sales-coach/agent';
import { contentCreatorAction } from '@/src/ai/agents/content-creator/agent';
import { financialModelingAction } from '@/src/ai/agents/financial-modeling/agent';
import { pitchDeckAction } from '@/src/ai/agents/pitch-deck/agent';
import { productManagerAction } from '@/src/ai/agents/product-manager/agent';
import { hiringAdvisorAction } from '@/src/ai/agents/hiring-advisor/agent';

/**
 * مفتاح تشغيل "مجلس الإدارة الافتراضي" (Panel of Experts) لكل وكيل.
 * عند التفعيل، يمر مخرج الوكيل عبر تداول داخلي مكوّن من 4 خبراء دائمين
 * + 3-4 متخصصين مختارين ديناميكياً، ويُسلَّم بتنسيق موحّد.
 *
 * يمكن تعطيله عبر متغير البيئة KALMERON_COUNCIL=off للاختبارات.
 */
// اللجنة خلف مفتاح، مغلق افتراضياً: لا تُستهلك أدوارها حتى يُفعَّل صراحةً.
const COUNCIL_ENABLED =
  councilEnabled() || process.env.KALMERON_COUNCIL === 'on';

/** سقف الاستدعاء الواحد في المسار المباشر، وميزانيته الكلية — داخل مهلة المسار. */
const DIRECT_ATTEMPT_TIMEOUT_MS = 15_000;
const DIRECT_CALL_BUDGET_MS = 18_000;

/** مساعد لتشغيل المجلس مع fallback إلى مخرج الوكيل الأصلي عند الفشل. */
async function withCouncil(opts: {
  agentName: string;
  agentDisplayNameAr: string;
  agentRoleAr: string;
  userMessage: string;
  uiContext?: unknown;
  userId?: string;
  draft?: string;
  fallback: string;
  /** true فقط عندما يكون fallback جواباً حقيقياً جاهزاً، لا اعتذاراً */
  fallbackIsAnswer?: boolean;
  /** اسم موضع النداء، يُسجَّل مع council_call بدل قراءة الـ stack (المبني مُصغَّر). */
  site?: string;
}): Promise<string> {
  // Phase C8 — inject founder-profile context into the agent role so the
  // council "remembers" prior sessions. Costs ~50-150 tokens but unlocks
  // continuity. Profile is captured in fire-and-forget below after the
  // user's message has been seen.
  // أي موضع نادٍ استدعى المجلس — يُسجَّل مع كل نداء لمعرفة المسار الفعلي.
  const councilSite = (() => {
    const frames = (new Error().stack || '').split('\n').slice(1);
    const frame = frames.find((l) => l.includes('/ai/orchestrator/supervisor.ts') || l.includes('/ai/organization/') || l.includes('/api/'));
    return (frame || '').trim().slice(0, 160);
  })();
  console.info(
    JSON.stringify({ event: 'council_call', agent: opts.agentName, site: opts.site || councilSite }),
  );

  const profile = getFounderProfile(opts.userId);
  const profileBlock = renderProfileContext(profile);
  const enrichedRole = profileBlock ? `${opts.agentRoleAr}${profileBlock}` : opts.agentRoleAr;

  // Fire-and-forget memory capture from the *user* message so the next turn
  // benefits from the new fact. Never blocks the response.
  if (opts.userId) {
    Promise.resolve()
      .then(async () => {
        // سؤال افتراضي لا يصبح حقيقة: الاستخراج نفسه يرفض أي صياغة استفهامية
        // أو افتراضية، وما يُحفظ يحمل كلام المستخدم ووقته كمصدر.
        const patch = await extractProfilePatchLLM(opts.userMessage);
        if (patch) {
          mergeFounderProfile(opts.userId!, patch, {
            saidText: opts.userMessage.slice(0, 400),
            saidAt: Date.now(),
          });
        }
      })
      .catch(() => undefined);
  }

  // اللجنة مغلقة: الجواب يأتي من نداء واحد مباشر بدور الوكيل نفسه، لا من نص
  // اعتذار. النداء يمر بالبوابة فيكتب سطر تكلفته مثل أي نداء آخر، فلا يعود
  // الجواب الوحيد في الدور هو النداء الوحيد بلا سطر.
  if (!COUNCIL_ENABLED) {
    if (opts.draft && opts.fallbackIsAnswer) return opts.draft;
    let directError: unknown;
    try {
      const { result } = await safeGenerateText(
        {
          model: MODELS.LITE,
          system: enrichedRole,
          prompt: opts.userMessage,
          maxRetries: 0,
        },
        {
          agent: `${opts.agentName}:direct`,
          userId: opts.userId,
          timeoutMs: DIRECT_ATTEMPT_TIMEOUT_MS,
          budgetMs: DIRECT_CALL_BUDGET_MS,
        },
      );
      const text = typeof result.text === 'string' ? result.text.trim() : '';
      if (text) return text;
    } catch (e) {
      directError = e;
    }
    // نص الاعتذار ليس جواباً: الدور ينتهي بحدث error مع استرداد، لا بـ done مع
    // خصم. المسودة أو المخرج البديل المعلن جوابان حقيقيان، فيبقى الدور محسوباً.
    // الخطأ الأصلي يُرمى كما هو (لا يُلفّ) حتى يبقى تصنيف رفض المزوّد ممكناً
    // في المسار، فيصل المستخدم سبب النفاد لا رسالة فنية عامة.
    const directOutcome = classifyDirectOutcome({
      text: '',
      draft: opts.draft,
      fallback: opts.fallback,
      fallbackIsAnswer: opts.fallbackIsAnswer,
    });
    if (directOutcome.kind === 'answer') return directOutcome.text;
    throw directError ?? new AgentFailureError(opts.agentName, directOutcome.reason);
  }
  const { markdown, result, error } = await runCouncilSafe({
    agentName: opts.agentName,
    agentDisplayNameAr: opts.agentDisplayNameAr,
    agentRoleAr: enrichedRole,
    userMessage: opts.userMessage,
    uiContext: opts.uiContext as Record<string, unknown> | undefined,
    userId: opts.userId,
    draft: opts.draft,
  });
  // العقد المالي: نص الاعتذار ليس جواباً. إن لم يوجد جواب حقيقي نرمي خطأ
  // ليصل الدور إلى حدث `error` مع استرداد، لا إلى `done` مع خصم.
  const outcome = classifyCouncilOutcome({
    hasResult: Boolean(result),
    markdown,
    draft: opts.draft,
    fallback: opts.fallback,
    fallbackIsAnswer: opts.fallbackIsAnswer,
    error,
  });
  if (outcome.kind === 'failure') throw new AgentFailureError(opts.agentName, outcome.reason);
  if (outcome.source !== 'council') return outcome.text;

  // Phase B6 — Reflexion: opt-in single-pass refinement when judge says so.
  if (REFLEXION_ENABLED) {
    try {
      const score = await judgeDraft({
        agentName: opts.agentName,
        userMessage: opts.userMessage,
        draftMarkdown: markdown,
        userId: opts.userId,
      });
      if (score?.shouldRefine) {
        const { markdown: refined, result: refinedResult } = await runCouncilSafe({
          agentName: opts.agentName,
          agentDisplayNameAr: opts.agentDisplayNameAr,
          agentRoleAr: enrichedRole,
          userMessage: opts.userMessage,
          uiContext: opts.uiContext as Record<string, unknown> | undefined,
          userId: opts.userId,
          draft: markdown, // hand the prior draft + critique back as the new draft
          mode: 'fast', // refinement is fine on a smaller roster
        });
        if (refinedResult) {
           
          // reflexion: agent refined successfully
          return refined;
        }
      }
    } catch {
      // Reflexion is best-effort; never let it break the response.
    }
  }
  return markdown;
}

/**
 * How much of a conversation one thread keeps.
 *
 * The state reducer appended forever and the checkpointer never forgot, so a
 * long thread grew without limit: every turn re-sent the client's whole history
 * and the accumulated state was added to it, so the stored conversation grew
 * faster than the conversation itself. Only the tail is read by the nodes (the
 * last message decides the route), so the oldest messages are what goes.
 */
export const MAX_THREAD_MESSAGES = 40;

/** How many threads the in-process checkpointer may hold before the oldest go. */
export const MAX_RETAINED_THREADS = 500;

export const SupervisorState = Annotation.Root({
  messages: Annotation<BaseMessage[]>({
    reducer: (a, b) => a.concat(b).slice(-MAX_THREAD_MESSAGES),
  }),
  isGuest: Annotation<boolean>(),
  messageCount: Annotation<number>(),
  uiContext: Annotation<unknown>(),
  intent: Annotation<string>(),
  nextStep: Annotation<string>(),
  userId: Annotation<string>(),
  /**
   * What an anonymous turn is rate-limited by: the hashed address the route
   * computed. Signed-in turns are keyed by `userId` and leave it unset.
   */
  rateKey: Annotation<string | undefined>(),
});

async function routerNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;

  if (state.isGuest && (state.messageCount || 0) >= 4) {
    return {
      messages: [new AIMessage('انتهت رسائلك التجريبية المجانية. سجّل الدخول للاستمرار!')],
      nextStep: '__end__',
    };
  }

  let route: IntentRoute;
  try {
    route = await routeIntent({
      message: lastMessage,
      uiContext: state.uiContext,
      userId: state.userId,
    });
  } catch (e) {
    if (e instanceof PromptInjectionBlockedError) {
      return {
        intent: 'GENERAL_CHAT',
        nextStep: '__end__',
        messages: [new AIMessage('تم رفض الطلب: اكتُشفت محاولة حقن أوامر في الرسالة. يرجى إعادة الصياغة.')],
      };
    }
    throw e;
  }

  // سطر واحد لكل قرار: النية، العقدة، السبب، والمصدر (نموذج أم fallback حتمي).
  logIntentRoute(route, { userId: state.userId, messageLength: (lastMessage || '').length });

  const matched = route.intent;
  const nextStep = route.node;

  const userId = state.userId || 'guest-system';
  const agentBucket = nextStep.replace(/_node$/, '') || 'general_chat';
  // A guest id is shared by every anonymous visitor, so those turns are counted
  // by the address the route passed in rather than by that placeholder.
  const rl = rateLimitAgent(userId, agentBucket, { limit: 15, windowMs: 60_000 }, state.rateKey);
  if (!rl.allowed) {
    return {
      intent: matched,
      nextStep: '__end__',
      messages: [new AIMessage(`تجاوزت حد استخدام وكيل ${agentBucket} (${rl.limit}/دقيقة). جرّب بعد قليل.`)],
    };
  }

  return { intent: matched, nextStep };
}

async function ideaValidatorNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  let draft = '';
  try {
    draft = await validateIdea(lastMessage);
  } catch (e) {
    draft = '';
  }
  const text = await withCouncil({
    agentName: 'idea-validator',
    agentDisplayNameAr: 'مُحلّل الأفكار',
    agentRoleAr: 'متخصص في تقييم أفكار المشاريع الريادية وتحليل SWOT والجدوى للسوق المصري',
    userMessage: lastMessage,
    uiContext: state.uiContext,
    userId: state.userId,
    draft,
    fallback: draft || 'حدث خطأ أثناء تحليل الفكرة. يرجى المحاولة مجدداً.',
  });
  return { messages: [new AIMessage(text)] };
}

async function planBuilderNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  let draft = '';
  try {
    const stream = await buildBusinessPlanStream(lastMessage, []);
    for await (const chunk of stream.textStream) draft += chunk;
  } catch (e) {
    draft = '';
  }
  const text = await withCouncil({
    agentName: 'plan-builder',
    agentDisplayNameAr: 'بنّاء الخطط',
    agentRoleAr: 'متخصص في بناء خطط العمل التفصيلية للمشاريع المصرية',
    userMessage: lastMessage,
    uiContext: state.uiContext,
    userId: state.userId,
    draft,
    fallback: draft || 'حدث خطأ أثناء بناء خطة العمل. يرجى المحاولة مجدداً.',
  });
  return { messages: [new AIMessage(text)] };
}

async function mistakeShieldNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  const uiContext = (state.uiContext ?? {}) as Record<string, unknown>;
  let draft = '';
  try {
    draft = await getProactiveWarnings((uiContext['stage'] as string | undefined) ?? 'general', lastMessage);
  } catch (e) {
    draft = '';
  }
  const text = await withCouncil({
    agentName: 'mistake-shield',
    agentDisplayNameAr: 'حارس الأخطاء',
    agentRoleAr: 'يكشف الأخطاء القاتلة والمخاطر الخفية في المشاريع المصرية الناشئة',
    userMessage: lastMessage,
    uiContext,
    userId: state.userId,
    draft,
    fallback: draft || 'حدث خطأ في وكيل حارس الأخطاء. يرجى المحاولة مجدداً.',
  });
  return { messages: [new AIMessage(text)] };
}

async function successMuseumNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  try {
    const companyMatch = lastMessage.match(/["«»]([^"«»]+)["«»]/) ||
      lastMessage.match(/شركة\s+(\S+)/) ||
      lastMessage.match(/نجاح\s+(\S+)/);
    const companyName = companyMatch ? companyMatch[1] : lastMessage.slice(0, 50);
    const analysis = await analyzeCompany(companyName);
    const formatted = `## تحليل ${analysis.companyName}

**القطاع:** ${analysis.sector} | **التأسيس:** ${analysis.founded}

### نظرة عامة
${analysis.overview}

### عوامل النجاح الرئيسية
${analysis.successFactors.map((f: string) => `- ${f}`).join('\n')}

### دروس لرائد الأعمال المصري
${analysis.lessonsForEgyptianEntrepreneurs.map((l: string) => `- ${l}`).join('\n')}

### الخلاصة
${analysis.keyTakeaways}`;
    const text = await withCouncil({
      agentName: 'success-museum',
      agentDisplayNameAr: 'متحف النجاح',
      agentRoleAr: 'يستخرج الدروس العملية من قصص نجاح الشركات للمؤسسين المصريين',
      userMessage: lastMessage,
      uiContext: state.uiContext,
      userId: state.userId,
      draft: formatted,
      fallback: formatted,
      fallbackIsAnswer: true,
    });
    return { messages: [new AIMessage(text)] };
  } catch (e) {
    return { messages: [new AIMessage('حدث خطأ في تحليل قصة النجاح. يرجى المحاولة مجدداً.')] };
  }
}

async function opportunityRadarNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  const uiContext = (state.uiContext ?? {}) as Record<string, unknown>;
  try {
    const opportunities = await getPersonalizedOpportunities(
      (uiContext['industry'] as string | undefined) ?? 'تقنية',
      (uiContext['stage'] as string | undefined) ?? 'idea',
      (uiContext['location'] as string | undefined) ?? 'القاهرة'
    );
    const formatted = `## الفرص المتاحة لك الآن 🎯

${opportunities.map((opp, i: number) => {
      const o = opp as Record<string, unknown>;
      return `### ${i + 1}. ${o['title']}
**النوع:** ${o['type']} | **الجهة:** ${o['organizer']}
**الموعد النهائي:** ${o['deadline']} | **المكان:** ${o['location']}
${o['description']}
🔗 [التقديم الآن](${o['link']})
---`;
    }).join('\n')}`;
    const text = await withCouncil({
      agentName: 'opportunity-radar',
      agentDisplayNameAr: 'رادار الفرص',
      agentRoleAr: 'يرشّح أفضل المنح والفعاليات والتمويل لرائد الأعمال المصري',
      userMessage: lastMessage,
      uiContext,
      userId: state.userId,
      draft: formatted,
      fallback: formatted,
      fallbackIsAnswer: true,
    });
    return { messages: [new AIMessage(text)] };
  } catch (e) {
    return { messages: [new AIMessage('حدث خطأ في البحث عن الفرص. يرجى المحاولة مجدداً.')] };
  }
}

async function cfoAgentNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  let draft = '';
  let toolCard = '';

  // Phase C7 — deterministic Egypt-Calc tool use. If the user's question
  // contains a tax/insurance/total-cost query with a number, hit the
  // Egypt-Calc service. The resulting Markdown card is returned to the user
  // *verbatim* (numbers must not be rewritten by the LLM); the council then
  // layers narrative + recommendations *around* it.
  try {
    const fq = extractFinanceQuery(lastMessage);
    if (fq) {
      if (fq.kind === 'income-tax') {
        const r = await calcIncomeTax(fq.amount);
        toolCard = formatFinanceResultMarkdown(fq, r);
      } else if (fq.kind === 'social-insurance') {
        const r = await calcSocialInsurance(fq.amount);
        toolCard = formatFinanceResultMarkdown(fq, r);
      } else if (fq.kind === 'total-cost') {
        const r = await calcTotalCost(fq.amount, fq.months || 12);
        toolCard = formatFinanceResultMarkdown(fq, r);
      }
      if (toolCard) draft = toolCard;
    }
  } catch (e) {
    // Egypt-Calc unreachable → fall through to LLM-based reasoning.
     
    // egypt-calc unreachable — falling through to LLM reasoning
  }

  if (!draft) {
    try {
      // as cast justified: original call used object form matching runtime JS behavior; positional sig added later
      const cfoCall = cfoAgentAction as unknown as (opts: { task: string; parameters: Record<string, unknown> }) => Promise<string>;
      draft = await cfoCall({ task: 'analyze-scenario', parameters: { description: lastMessage } });
    } catch (e) {
      draft = '';
    }
  }

  // When we have authoritative tool output, prepend it verbatim to the
  // council answer so the user *always* sees the deterministic figures even
  // if the council narrative drifts. We also short-circuit to the tool card
  // alone when the council itself fails (quota / outage), so finance
  // questions degrade gracefully into "numbers without prose" rather than
  // an error message.
  const text = await withCouncil({
    agentName: 'cfo-agent',
    agentDisplayNameAr: 'المدير المالي',
    agentRoleAr: 'مدير مالي يبني نمذجة مالية وتدفقات نقدية وتقييماً للسوق المصري',
    userMessage: lastMessage,
    uiContext: state.uiContext,
    userId: state.userId,
    draft,
    fallback: draft || 'حدث خطأ في وكيل المدير المالي. يرجى المحاولة مجدداً.',
  });
  // If we have a deterministic Egypt-Calc card, prepend it so the user *always*
  // sees the authoritative numbers — even if the council narrative drifts or
  // entirely fails. This preserves the C7 acceptance: a tax-bracket question
  // is answered with deterministic numbers from Egypt-Calc.
  const finalText =
    toolCard && !text.includes(toolCard)
      ? `${toolCard}\n\n---\n\n${text}`
      : text;
  return { messages: [new AIMessage(finalText)] };
}

async function legalGuideNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  let draft = '';
  try {
    draft = await legalGuideAction(lastMessage);
  } catch (e) {
    draft = '';
  }
  const text = await withCouncil({
    agentName: 'legal-guide',
    agentDisplayNameAr: 'المرشد القانوني',
    agentRoleAr: 'مستشار قانوني متخصص في تأسيس الشركات والعقود والتشريعات المصرية',
    userMessage: lastMessage,
    uiContext: state.uiContext,
    userId: state.userId,
    draft,
    fallback: draft || 'حدث خطأ في المرشد القانوني. يرجى المحاولة مجدداً.',
  });
  return { messages: [new AIMessage(text)] };
}

async function realEstateNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  try {
    const text = await withCouncil({
      agentName: 'real-estate',
      agentDisplayNameAr: 'خبير العقارات',
      agentRoleAr:
        'خبير عقارات استثمارية في مصر متخصص في حساب ROI، قاعدة الـ1%، تقييم الصفقات، وتحليل الأسواق العقارية لعام 2026',
      userMessage: lastMessage,
      uiContext: state.uiContext,
      userId: state.userId,
      fallback: 'حدث خطأ في خبير العقارات. يرجى المحاولة مجدداً.',
    });
    return { messages: [new AIMessage(text)] };
  } catch (e) {
    if (e instanceof PromptInjectionBlockedError) {
      return { messages: [new AIMessage('تم رفض الطلب: اكتُشفت محاولة حقن أوامر في الرسالة. يرجى إعادة الصياغة.')] };
    }
    throw e;
  }
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// C-Suite Executive Nodes — المجلس التنفيذي
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function ceoAgentNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  try {
    const result = await ceoAgentAction({
      message: lastMessage,
      context: JSON.stringify(state.uiContext || {}),
      urgency: 'medium',
    });
    const formatted = [
      `## 🏛️ المدير التنفيذي — التقييم الاستراتيجي\n`,
      result.executiveSummary ? `**الملخص التنفيذي:** ${result.executiveSummary}\n` : '',
      result.assessment ? `**التقييم:** ${result.assessment}\n` : '',
      result.recommendation ? `**التوصية:** ${result.recommendation}\n` : '',
      result.delegatedTo ? `**التفويض إلى:** ${result.delegatedTo}\n` : '',
      result.riskFlags?.length ? `**مؤشرات الخطر:** ${result.riskFlags.join('، ')}\n` : '',
      `**الخطوة التالية:** ${result.nextAction}`,
    ].filter(Boolean).join('\n');
    const text = await withCouncil({
      agentName: 'ceo-agent',
      agentDisplayNameAr: 'المدير التنفيذي',
      agentRoleAr: 'الرئيس التنفيذي لمنظومة كلميرون — يُقيّم ويوجّه ويتخذ القرارات الاستراتيجية الكبرى على مستوى المنظمة',
      userMessage: lastMessage,
      uiContext: state.uiContext,
      userId: state.userId,
      draft: formatted,
      fallback: formatted,
      fallbackIsAnswer: true,
    });
    return { messages: [new AIMessage(text)] };
  } catch (e) {
    if (e instanceof PromptInjectionBlockedError) {
      return { messages: [new AIMessage('تم رفض الطلب: اكتُشفت محاولة حقن أوامر في الرسالة.')] };
    }
    throw e;
  }
}

async function cooAgentNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  try {
    const draft = await cooAgentAction({
      message: lastMessage,
      context: JSON.stringify(state.uiContext || {}),
      focusArea: 'general',
    });
    const text = await withCouncil({
      agentName: 'coo-agent',
      agentDisplayNameAr: 'مدير العمليات التنفيذي',
      agentRoleAr: 'الرئيس التنفيذي للعمليات — يحوّل الاستراتيجية لخطوات تشغيلية قابلة للتنفيذ والقياس',
      userMessage: lastMessage,
      uiContext: state.uiContext,
      userId: state.userId,
      draft,
      fallback: draft,
    });
    return { messages: [new AIMessage(text)] };
  } catch (e) {
    if (e instanceof PromptInjectionBlockedError) {
      return { messages: [new AIMessage('تم رفض الطلب: اكتُشفت محاولة حقن أوامر في الرسالة.')] };
    }
    throw e;
  }
}

async function cmoAgentNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  try {
    const draft = await cmoAgentAction({
      message: lastMessage,
      currentStage: 'growth',
    });
    const text = await withCouncil({
      agentName: 'cmo-agent',
      agentDisplayNameAr: 'مدير التسويق التنفيذي',
      agentRoleAr: 'الرئيس التنفيذي للتسويق — يبني العلامة التجارية ويصمّم استراتيجيات النمو للسوق العربي',
      userMessage: lastMessage,
      uiContext: state.uiContext,
      userId: state.userId,
      draft,
      fallback: draft,
    });
    return { messages: [new AIMessage(text)] };
  } catch (e) {
    if (e instanceof PromptInjectionBlockedError) {
      return { messages: [new AIMessage('تم رفض الطلب: اكتُشفت محاولة حقن أوامر في الرسالة.')] };
    }
    throw e;
  }
}

async function ctoAgentNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  try {
    const draft = await ctoAgentAction({
      message: lastMessage,
      stage: 'growth',
    });
    const text = await withCouncil({
      agentName: 'cto-agent',
      agentDisplayNameAr: 'مدير التقنية التنفيذي',
      agentRoleAr: 'الرئيس التنفيذي للتقنية — يُقيّم التكنولوجيا ويصمّم البنية التحتية ويقود التحول الرقمي',
      userMessage: lastMessage,
      uiContext: state.uiContext,
      userId: state.userId,
      draft,
      fallback: draft,
    });
    return { messages: [new AIMessage(text)] };
  } catch (e) {
    if (e instanceof PromptInjectionBlockedError) {
      return { messages: [new AIMessage('تم رفض الطلب: اكتُشفت محاولة حقن أوامر في الرسالة.')] };
    }
    throw e;
  }
}

async function cloAgentNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  try {
    const draft = await cloAgentAction({
      message: lastMessage,
      jurisdiction: 'egypt',
    });
    const text = await withCouncil({
      agentName: 'clo-agent',
      agentDisplayNameAr: 'المستشار القانوني الأول',
      agentRoleAr: 'الرئيس التنفيذي للشؤون القانونية — يُحلّل المخاطر القانونية ويضمن الامتثال للقانون المصري والدولي',
      userMessage: lastMessage,
      uiContext: state.uiContext,
      userId: state.userId,
      draft,
      fallback: draft,
    });
    return { messages: [new AIMessage(text)] };
  } catch (e) {
    if (e instanceof PromptInjectionBlockedError) {
      return { messages: [new AIMessage('تم رفض الطلب: اكتُشفت محاولة حقن أوامر في الرسالة.')] };
    }
    throw e;
  }
}

async function chroAgentNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  try {
    const draft = await chroAgentAction({
      message: lastMessage,
      hrChallenge: 'general',
      stage: 'startup',
    });
    const text = await withCouncil({
      agentName: 'chro-agent',
      agentDisplayNameAr: 'مدير الموارد البشرية التنفيذي',
      agentRoleAr: 'الرئيس التنفيذي للموارد البشرية — يستقطب المواهب ويبني ثقافة مؤسسية قوية وهياكل تنظيمية فعّالة',
      userMessage: lastMessage,
      uiContext: state.uiContext,
      userId: state.userId,
      draft,
      fallback: draft,
    });
    return { messages: [new AIMessage(text)] };
  } catch (e) {
    if (e instanceof PromptInjectionBlockedError) {
      return { messages: [new AIMessage('تم رفض الطلب: اكتُشفت محاولة حقن أوامر في الرسالة.')] };
    }
    throw e;
  }
}

async function csoAgentNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  try {
    const draft = await csoAgentAction({
      message: lastMessage,
      horizonYears: 3,
      focusArea: 'general',
    });
    const text = await withCouncil({
      agentName: 'cso-agent',
      agentDisplayNameAr: 'مدير الاستراتيجية التنفيذي',
      agentRoleAr: 'الرئيس التنفيذي للاستراتيجية — يرصد الفرص ويصمّم التوسع ويبني رؤية الأعمال على المدى البعيد',
      userMessage: lastMessage,
      uiContext: state.uiContext,
      userId: state.userId,
      draft,
      fallback: draft,
    });
    return { messages: [new AIMessage(text)] };
  } catch (e) {
    if (e instanceof PromptInjectionBlockedError) {
      return { messages: [new AIMessage('تم رفض الطلب: اكتُشفت محاولة حقن أوامر في الرسالة.')] };
    }
    throw e;
  }
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// وكلاء التخصص العميق — Deep Specialist Nodes
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function competitorIntelNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  let draft = '';
  try {
    const industryMatch = lastMessage.match(/قطاع\s+["«»]?([^"«»،,]+)["«»]?/) ||
      lastMessage.match(/industry[:\s]+([^\n،,]+)/i);
    const companyMatch = lastMessage.match(/شركة\s+["«»]?([^"«»،,\s]+)["«»]?/);
    const industry = industryMatch ? industryMatch[1].trim() : lastMessage.slice(0, 60);
    const company = companyMatch ? companyMatch[1].trim() : undefined;
    draft = await competitorIntelAction(industry, company);
  } catch (e) {
    draft = '';
  }
  const text = await withCouncil({
    agentName: 'competitor-intel',
    agentDisplayNameAr: 'محلل المنافسين',
    agentRoleAr: 'خبير استخباراتي متخصص في تحليل المنافسين وتحديد الفجوات التنافسية للسوق المصري',
    userMessage: lastMessage,
    uiContext: state.uiContext,
    userId: state.userId,
    draft,
    fallback: draft || 'حدث خطأ في تحليل المنافسين. يرجى المحاولة مجدداً.',
  });
  return { messages: [new AIMessage(text)] };
}

async function wellbeingCoachNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  let draft = '';
  try {
    draft = await quickCheckInAction(lastMessage);
  } catch (e) {
    draft = '';
  }
  const text = await withCouncil({
    agentName: 'wellbeing-coach',
    agentDisplayNameAr: 'مدرب الرفاه النفسي',
    agentRoleAr: 'مدرب متخصص في رفاه رواد الأعمال ومساعدتهم على إدارة الضغط والتوازن بين العمل والحياة الشخصية',
    userMessage: lastMessage,
    uiContext: state.uiContext,
    userId: state.userId,
    draft,
    fallback: draft || 'حدث خطأ في وكيل الرفاه النفسي. يرجى المحاولة مجدداً.',
  });
  return { messages: [new AIMessage(text)] };
}

async function salesCoachNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  let draft = '';
  try {
    const productMatch = lastMessage.match(/منتج\s+["«»]?([^"«»،,]+)["«»]?/) ||
      lastMessage.match(/product[:\s]+([^\n،,]+)/i);
    const targetMatch = lastMessage.match(/عميل\s+["«»]?([^"«»،,]+)["«»]?/) ||
      lastMessage.match(/(?:لـ|لـِ|للـ)\s+["«»]?([^"«»،,]+)["«»]?/);
    const product = productMatch ? productMatch[1].trim() : lastMessage.slice(0, 50);
    const target = targetMatch ? targetMatch[1].trim() : 'السوق المصري';
    const challengeMatch = lastMessage.match(/تحدي[:\s]+([^\n.]+)/);
    const challenge = challengeMatch ? challengeMatch[1].trim() : lastMessage;
    draft = await salesCoachAction(product, target, challenge);
  } catch (e) {
    draft = '';
  }
  const text = await withCouncil({
    agentName: 'sales-coach',
    agentDisplayNameAr: 'مدرب المبيعات',
    agentRoleAr: 'مدرب مبيعات متخصص في بناء استراتيجيات البيع وتقنيات الإقناع للسوق المصري',
    userMessage: lastMessage,
    uiContext: state.uiContext,
    userId: state.userId,
    draft,
    fallback: draft || 'حدث خطأ في وكيل مدرب المبيعات. يرجى المحاولة مجدداً.',
  });
  return { messages: [new AIMessage(text)] };
}

async function contentCreatorNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  let draft = '';
  try {
    const typeMap: Record<string, 'social-post' | 'blog-article' | 'video-script' | 'email' | 'ad-copy' | 'thread'> = {
      'منشور': 'social-post', 'سوشيال': 'social-post', 'مقال': 'blog-article',
      'فيديو': 'video-script', 'إيميل': 'email', 'email': 'email',
      'إعلان': 'ad-copy', 'thread': 'thread',
    };
    let contentType: 'social-post' | 'blog-article' | 'video-script' | 'email' | 'ad-copy' | 'case-study' | 'thread' = 'social-post';
    for (const [kw, t] of Object.entries(typeMap)) {
      if (lastMessage.toLowerCase().includes(kw)) { contentType = t; break; }
    }
    const result = await contentCreatorAction({
      contentType,
      topic: lastMessage,
      tone: 'inspiring',
    });
    draft = typeof result === 'string' ? result : result.content;
  } catch (e) {
    draft = '';
  }
  const text = await withCouncil({
    agentName: 'content-creator',
    agentDisplayNameAr: 'منشئ المحتوى',
    agentRoleAr: 'متخصص في إنشاء محتوى رقمي جذاب وفعّال للعلامات التجارية العربية عبر جميع المنصات',
    userMessage: lastMessage,
    uiContext: state.uiContext,
    userId: state.userId,
    draft,
    fallback: draft || 'حدث خطأ في وكيل منشئ المحتوى. يرجى المحاولة مجدداً.',
  });
  return { messages: [new AIMessage(text)] };
}

async function financialModelingNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  let draft = '';
  try {
    const typeMap: Record<string, 'dcf' | 'unit-economics' | 'three-statement' | 'valuation' | 'scenario'> = {
      'dcf': 'dcf', 'unit economics': 'unit-economics', 'ltv': 'unit-economics',
      'cac': 'unit-economics', 'three statement': 'three-statement', 'valuation': 'valuation',
      'تقييم': 'valuation', 'سيناريو': 'scenario', 'scenario': 'scenario',
    };
    let modelType: 'dcf' | 'unit-economics' | 'three-statement' | 'valuation' | 'scenario' = 'scenario';
    for (const [kw, t] of Object.entries(typeMap)) {
      if (lastMessage.toLowerCase().includes(kw)) { modelType = t; break; }
    }
    const result = await financialModelingAction({
      modelType,
      businessData: { description: lastMessage },
      horizon: 3,
      userId: state.userId,
    });
    draft = typeof result === 'string' ? result : result.model;
  } catch (e) {
    draft = '';
  }
  const text = await withCouncil({
    agentName: 'financial-modeling',
    agentDisplayNameAr: 'خبير النمذجة المالية',
    agentRoleAr: 'خبير في بناء النماذج المالية المتقدمة (DCF، Unit Economics، Valuation) للشركات الناشئة في مصر',
    userMessage: lastMessage,
    uiContext: state.uiContext,
    userId: state.userId,
    draft,
    fallback: draft || 'حدث خطأ في وكيل النمذجة المالية. يرجى المحاولة مجدداً.',
  });
  return { messages: [new AIMessage(text)] };
}

async function pitchDeckNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  const uiContext = (state.uiContext || {}) as Record<string, unknown>;
  let draft = '';
  try {
    const result = await pitchDeckAction({
      business: {
        name: (uiContext.companyName as string) || 'شركتي الناشئة',
        sector: (uiContext.industry as string) || 'تقنية',
        problem: lastMessage,
        solution: 'حل مبتكر للسوق المصري',
        stage: (uiContext.stage as string) || 'seed',
      },
      format: 'full-narrative',
    });
    draft = typeof result === 'string' ? result : result.deck;
  } catch (e) {
    draft = '';
  }
  const text = await withCouncil({
    agentName: 'pitch-deck',
    agentDisplayNameAr: 'منشئ عروض الاستثمار',
    agentRoleAr: 'خبير في إنشاء Pitch Decks مقنعة للمستثمرين في السوق المصري والخليجي',
    userMessage: lastMessage,
    uiContext: state.uiContext,
    userId: state.userId,
    draft,
    fallback: draft || 'حدث خطأ في وكيل عروض الاستثمار. يرجى المحاولة مجدداً.',
  });
  return { messages: [new AIMessage(text)] };
}

async function productManagerNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  let draft = '';
  try {
    const taskMap: Record<string, 'write-prd' | 'prioritize-features' | 'create-roadmap' | 'user-stories' | 'define-metrics'> = {
      'prd': 'write-prd', 'user stories': 'user-stories', 'user story': 'user-stories',
      'roadmap': 'create-roadmap', 'أولويات': 'prioritize-features', 'rice': 'prioritize-features',
      'metrics': 'define-metrics', 'مؤشرات': 'define-metrics', 'north star': 'define-metrics',
    };
    let task: 'write-prd' | 'prioritize-features' | 'create-roadmap' | 'user-stories' | 'define-metrics' = 'write-prd';
    for (const [kw, t] of Object.entries(taskMap)) {
      if (lastMessage.toLowerCase().includes(kw)) { task = t; break; }
    }
    const result = await productManagerAction({
      task,
      productContext: lastMessage,
    });
    draft = typeof result === 'string' ? result : result.output;
  } catch (e) {
    draft = '';
  }
  const text = await withCouncil({
    agentName: 'product-manager',
    agentDisplayNameAr: 'مدير المنتج',
    agentRoleAr: 'مدير منتج متمرس يبني PRDs وخرائط طريق وأولويات ميزات للمنتجات الرقمية',
    userMessage: lastMessage,
    uiContext: state.uiContext,
    userId: state.userId,
    draft,
    fallback: draft || 'حدث خطأ في وكيل مدير المنتج. يرجى المحاولة مجدداً.',
  });
  return { messages: [new AIMessage(text)] };
}

async function hiringAdvisorNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  const uiContext = (state.uiContext || {}) as Record<string, unknown>;
  let draft = '';
  try {
    const roleMatch = lastMessage.match(/(?:توظيف|تعيين|أبحث\s+عن)\s+["«»]?([^"«»،,\n]+)["«»]?/) ||
      lastMessage.match(/(?:hire|hiring)\s+(?:a\s+)?([^\n،,]+)/i);
    const role = roleMatch ? roleMatch[1].trim() : lastMessage.slice(0, 60);
    const stage = (uiContext.stage as string) || 'startup';
    draft = await hiringAdvisorAction(role, stage);
  } catch (e) {
    draft = '';
  }
  const text = await withCouncil({
    agentName: 'hiring-advisor',
    agentDisplayNameAr: 'مستشار التوظيف',
    agentRoleAr: 'مستشار توظيف متخصص في بناء فرق العمل للشركات الناشئة في السوق المصري',
    userMessage: lastMessage,
    uiContext: state.uiContext,
    userId: state.userId,
    draft,
    fallback: draft || 'حدث خطأ في وكيل مستشار التوظيف. يرجى المحاولة مجدداً.',
  });
  return { messages: [new AIMessage(text)] };
}

async function adminNode(state: typeof SupervisorState.State) {
  return {
    messages: [new AIMessage('🔒 وكلاء الإدارة (الأمن، تجربة المستخدم، الامتثال) يراقبون استقرار النظام. يُرجى الانتقال للوحة الإدارة للتفاصيل.')],
  };
}

/**
 * جواب مباشر: استدعاء واحد على نموذج سريع، بسقف زمني داخل ميزانية المسار.
 * لا مجلس، ولا خطوة توجيه. الفشل يرمي AgentFailureError فيسترد المسار الرصيد.
 */
async function answerDirect(opts: {
  agentRoleAr: string;
  userMessage: string;
  userId?: string;
}): Promise<string> {
  const { result } = await safeGenerateText(
    {
      model: MODELS.LITE,
      system: opts.agentRoleAr,
      prompt: opts.userMessage,
      maxRetries: 0,
    },
    {
      agent: 'general-chat:direct',
      userId: opts.userId,
      timeoutMs: DIRECT_ATTEMPT_TIMEOUT_MS,
      budgetMs: DIRECT_CALL_BUDGET_MS,
    },
  );
  const text = typeof result.text === 'string' ? result.text.trim() : '';
  if (!text) throw new AgentFailureError('general-chat', 'direct_empty_answer');
  return text;
}

async function generalChatNode(state: typeof SupervisorState.State) {
  const lastMessage = state.messages[state.messages.length - 1]?.content as string;
  const decision = classifyTurnRoute({
    message: lastMessage,
    hasUiContext: Boolean(state.uiContext),
    override: routingOverrideFromEnv(),
  });
  console.info(
    JSON.stringify({
      event: 'turn_route',
      agent: 'general-chat',
      route: decision.route,
      signal: decision.signal,
      reason: decision.reason,
      length: (lastMessage || '').length,
    }),
  );
  try {
    if (decision.route === 'direct') {
      const direct = await answerDirect({
        agentRoleAr:
          'المستشار الاستراتيجي العام لرواد الأعمال المصريين. أجب بإجابة مباشرة قصيرة بالعربية الفصحى المعاصرة، دون مقدمات.',
        userMessage: lastMessage,
        userId: state.userId,
      });
      return { messages: [new AIMessage(direct)] };
    }
    const text = await withCouncil({
      agentName: 'general-chat',
      site: 'supervisor:general_chat_node',
      agentDisplayNameAr: 'كلميرون',
      agentRoleAr:
        'المستشار الاستراتيجي العام لرواد الأعمال المصريين، يقدم نصائح قوية وموجهة للتطبيق العملي بالعربية الفصحى المعاصرة',
      userMessage: lastMessage,
      uiContext: state.uiContext,
      userId: state.userId,
      fallback: 'حدث خطأ في الردّ. يرجى المحاولة مجدداً.',
    });
    return { messages: [new AIMessage(text)] };
  } catch (e) {
    if (e instanceof PromptInjectionBlockedError) {
      return { messages: [new AIMessage('تم رفض الطلب: اكتُشفت محاولة حقن أوامر في الرسالة. يرجى إعادة الصياغة.')] };
    }
    throw e;
  }
}

function supervisorRouter(state: typeof SupervisorState.State) {
  if (state.nextStep === '__end__') return END;
  return state.nextStep || 'general_chat_node';
}

export const supervisorWorkflow = new StateGraph(SupervisorState)
  .addNode('router', routerNode)
  // وكلاء المشاريع المتخصصون
  .addNode('idea_validator_node', ideaValidatorNode)
  .addNode('plan_builder_node', planBuilderNode)
  .addNode('mistake_shield_node', mistakeShieldNode)
  .addNode('success_museum_node', successMuseumNode)
  .addNode('opportunity_radar_node', opportunityRadarNode)
  .addNode('cfo_agent_node', cfoAgentNode)
  .addNode('legal_guide_node', legalGuideNode)
  .addNode('real_estate_node', realEstateNode)
  .addNode('admin_node', adminNode)
  .addNode('general_chat_node', generalChatNode)
  // وكلاء التخصص العميق
  .addNode('competitor_intel_node', competitorIntelNode)
  .addNode('wellbeing_coach_node', wellbeingCoachNode)
  .addNode('sales_coach_node', salesCoachNode)
  .addNode('content_creator_node', contentCreatorNode)
  .addNode('financial_modeling_node', financialModelingNode)
  .addNode('pitch_deck_node', pitchDeckNode)
  .addNode('product_manager_node', productManagerNode)
  .addNode('hiring_advisor_node', hiringAdvisorNode)
  // المجلس التنفيذي C-Suite
  .addNode('ceo_agent_node', ceoAgentNode)
  .addNode('coo_agent_node', cooAgentNode)
  .addNode('cmo_agent_node', cmoAgentNode)
  .addNode('cto_agent_node', ctoAgentNode)
  .addNode('clo_agent_node', cloAgentNode)
  .addNode('chro_agent_node', chroAgentNode)
  .addNode('cso_agent_node', csoAgentNode)
  .addEdge('__start__', 'router')
  .addConditionalEdges('router', supervisorRouter)
  .addEdge('idea_validator_node', END)
  .addEdge('plan_builder_node', END)
  .addEdge('mistake_shield_node', END)
  .addEdge('success_museum_node', END)
  .addEdge('opportunity_radar_node', END)
  .addEdge('cfo_agent_node', END)
  .addEdge('legal_guide_node', END)
  .addEdge('real_estate_node', END)
  .addEdge('admin_node', END)
  .addEdge('general_chat_node', END)
  .addEdge('competitor_intel_node', END)
  .addEdge('wellbeing_coach_node', END)
  .addEdge('sales_coach_node', END)
  .addEdge('content_creator_node', END)
  .addEdge('financial_modeling_node', END)
  .addEdge('pitch_deck_node', END)
  .addEdge('product_manager_node', END)
  .addEdge('hiring_advisor_node', END)
  .addEdge('ceo_agent_node', END)
  .addEdge('coo_agent_node', END)
  .addEdge('cmo_agent_node', END)
  .addEdge('cto_agent_node', END)
  .addEdge('clo_agent_node', END)
  .addEdge('chro_agent_node', END)
  .addEdge('cso_agent_node', END);

const checkpointer = new MemorySaver();
const threadRetention = createThreadRetention(MAX_RETAINED_THREADS);

export const intelligentOrchestrator = supervisorWorkflow.compile({ checkpointer });

/**
 * Count a thread as used and drop the oldest ones past the cap.
 *
 * Called before a turn runs. Without it the checkpointer's map only grows: a
 * client that sends a new thread id every turn adds a checkpoint per turn for
 * the life of the instance.
 */
export function noteThreadUse(threadId: string): void {
  for (const evicted of threadRetention.touch(threadId)) {
    void checkpointer.deleteThread(evicted).catch(() => {
      /* the thread may never have been written; nothing to drop */
    });
  }
}

/**
 * Drop a thread's state on purpose. Guests use it after every turn: their thread
 * id is per-request, so keeping it would only accumulate state nobody can reach.
 * Signed-in threads are kept, because that state is their conversation.
 */
export function releaseThread(threadId: string): void {
  threadRetention.forget(threadId);
  void checkpointer.deleteThread(threadId).catch(() => {
    /* nothing stored under this id */
  });
}

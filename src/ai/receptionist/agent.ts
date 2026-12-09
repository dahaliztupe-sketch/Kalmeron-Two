// ts-nocheck: reason=complex agent/crew patterns; scheduled for typed refactor
// @ts-nocheck
import { governedFor } from '@/src/lib/llm/governed';

const gov = governedFor('receptionist');
  /**
   * Receptionist Agent — الواجهة الوحيدة للمستخدم (/chat).
   * نموذج: gemini-2.5-flash (زمن استجابة منخفض جدًا).
   */
  
  import { MODELS } from '@/src/lib/gemini';
  import { orchestrate } from '../organization/governance/orchestrator';
  import { observe, reflect } from '@/src/lib/memory/shared-memory';
  import { getAgentContext } from '@/src/lib/memory/context-provider';
  import {
    receiveMessage as receiveChannelMessage,
    sendMessage as sendChannelMessage,
    type Channel,
  } from '@/src/lib/integrations/omnichannel';

  const PROGRESS_MESSAGES: Record<string, string> = {
    marketing: 'فريق التسويق يعمل على استراتيجيتك...',
    product: 'فريق المنتج يحلّل احتياجاتك...',
    finance: 'فريق المالية يبني النموذج المالي...',
    sales: 'فريق المبيعات يجهّز قمع البيع...',
    support: 'فريق خدمة العملاء يجهز الردود...',
    hr: 'فريق الموارد البشرية يصمم الهيكل...',
    legal: 'الفريق القانوني يراجع الالتزامات...',
    monitoring: 'فريق المراقبة يتحقق من الأداء والتكاليف...',
  };

  export interface ReceptionistResponse {
    text: string;
    intent?: string;
    taskId?: string;
    departments?: string[];
    progressMessages?: string[];
  }

  /**
   * استقبال رسائل من قنوات خارجية (واتساب/تيليجرام/بريد) وتمريرها إلى وكيل
   * الاستقبال بنفس الواجهة الموحّدة. تحلّ هوية المستخدم عبر بوابة القنوات.
   */
  export async function receptionistHandleChannelMessage(args: {
    channel: Channel;
    senderId: string;
    text: string;
    raw?: unknown;
  }) {
    const inbound = await receiveChannelMessage(args.channel, { text: args.text, raw: args.raw }, args.senderId);
    const userId = inbound.userId || `${args.channel}:${args.senderId}`;
    const response = await receptionistRespond({ userId, message: args.text, channel: args.channel });
    // أرسل الردّ مرة أخرى عبر نفس القناة (best-effort).
    sendChannelMessage(args.channel, { text: response.text }, args.senderId).catch(() => {});
    return response;
  }

  /** القناة كما تُحفظ في مصدر الذكرى. */
  function memorySource(channel: Channel | undefined): 'web' | 'whatsapp' | 'telegram' | 'unknown' {
    if (channel === 'whatsapp') return 'whatsapp';
    if (channel === 'telegram') return 'telegram';
    if (channel === 'web') return 'web';
    return 'unknown';
  }

  export async function receptionistRespond(args: {
    userId: string;
    message: string;
    uiContext?: Record<string, unknown>;
    segment?: unknown;
    threadId?: string;
    /** القناة التي جاءت منها الرسالة: تُكتب كمصدر للذكرى، لا «غير معروف». */
    channel?: Channel;
  }): Promise<ReceptionistResponse> {
    // 1. Pull shared-memory context
    const { contextSummary } = await getAgentContext(args.userId);

    // 2. Quick intent triage with Lite model — decide if delegation is needed.
    const { text: triage } = await gov.generateText({
      model: MODELS.LITE,
      system: `أنت وكيل الاستقبال في كلميرون. أجب بكلمة واحدة فقط:
  DELEGATE — إذا كان الطلب يحتاج فريقًا متخصصًا (تحليل، خطة، استراتيجية، عقد، تمويل، حملة...).
  DIRECT — إذا كان السؤال عام أو ترحيب أو معلومة سريعة.`,
      prompt: `السياق:\n${contextSummary || '(لا يوجد سياق سابق)'}\nالرسالة: ${args.message}`,
    });

    const route = triage.toUpperCase().includes('DELEGATE') ? 'DELEGATE' : 'DIRECT';

    if (route === 'DIRECT') {
      const { text } = await gov.generateText({
        model: MODELS.LITE,
        system: `أنت كلميرون، المساعد الذكي لرواد الأعمال المصريين. ردّ بإيجاز ولطف بالعربية.
  إذا كانت لديك معلومات في السياق فاستخدمها.`,
        prompt: `السياق:\n${contextSummary}\nالرسالة: ${args.message}`,
      });
      // Update shared memory in background
      const source = memorySource(args.channel);
      observe(args.userId, { userMessage: args.message, source })
        .then(facts => reflect(args.userId, facts, { saidText: args.message, source }))
        .catch(()=>{});
      return { text, intent: 'DIRECT' };
    }

    // 3. Delegate to Global Orchestrator
    const { taskId, plan, results } = await orchestrate({
      userId: args.userId,
      message: args.message,
      uiContext: args.uiContext,
      segment: args.segment,
      threadId: args.threadId,
    });

    const progressMessages = plan.departments.map(d => PROGRESS_MESSAGES[d] || `فريق ${d} يعمل...`);

    // 4. Compose final response
    const summary = await gov.generateText({
      model: MODELS.FLASH,
      system: `أنت كلميرون. اجمع نتائج الفرق التالية في رد واحد منظّم بالعربية، مع عناوين فرعية لكل قسم.
  كن عمليًا ومباشرًا، وقدّم خطوات قابلة للتنفيذ.`,
      prompt: `الطلب الأصلي: ${args.message}
  السياق: ${contextSummary}
  نتائج الفرق:
  ${JSON.stringify(results, null, 2).slice(0, 3000)}`,
    });

    {
      const source = memorySource(args.channel);
      observe(args.userId, { userMessage: args.message, source })
        .then(facts => reflect(args.userId, facts, { saidText: args.message, source }))
        .catch(()=>{});
    }

    return {
      text: summary.text,
      intent: 'ORCHESTRATED',
      taskId,
      departments: plan.departments,
      progressMessages,
    };
  }
  
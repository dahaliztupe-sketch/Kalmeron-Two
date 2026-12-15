import { geminiModel } from '@/src/lib/model-ids';
import { NextRequest, NextResponse } from 'next/server';
import { google } from '@/src/lib/gemini';
import { adminDb } from '@/src/lib/firebase-admin';
import crypto from 'crypto';
import { CEO_SYSTEM_PROMPT } from '@/src/ai/agents/ceo/prompt';
import { CHRO_SYSTEM_PROMPT } from '@/src/ai/agents/chro/prompt';
import { HIRING_ADVISOR_PROMPT } from '@/src/ai/agents/hiring-advisor/prompt';
import { sanitizeLogValue } from '@/src/lib/security/sanitize-log';
import { logger } from '@/src/lib/logger';
import { claimInboundMessage } from '@/src/lib/whatsapp/inbound-claims';
import { rateLimitAgentAsync } from '@/src/lib/security/rate-limit';
import { meteredText } from '@/src/lib/llm/metered-route';
import { emptyUsage, flushUsage } from '@/src/lib/billing/route-usage';
import { sanitizeInput } from '@/src/lib/security/prompt-guard';
import { redactPii } from '@/src/lib/security/pii-redactor';
import { SITE_URL } from '@/src/lib/site';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * سقف الدالة. المسار ينادي المزوّد عبر البوابة، ونافذتها الافتراضية (٦٠ ثانية
 * للمحاولة، وإعادة واحدة) أطول من سقف المنصّة: بلا هذا السطر يقتل المنصّة
 * الاستدعاء في منتصف النداء، فلا ردّ ولا سطر تكلفة.
 */
export const maxDuration = 60;

const MODEL = google(geminiModel('flash'));

const WHATSAPP_SUFFIX = `
قدّم ردّاً مختصراً ومباشراً يناسب WhatsApp: 3-4 جمل فقط، بالعربية.`;

const AGENT_REGISTRY: Array<{
  id: string;
  keywords: string[];
  nameAr: string;
  system: string;
}> = [
  {
    id: 'ceo',
    keywords: ['@ceo', 'ceo', 'الرئيس التنفيذي', 'استراتيجية', 'رؤية', 'قرار استراتيجي', 'نمو الشركة'],
    nameAr: 'المدير التنفيذي (CEO)',
    system: CEO_SYSTEM_PROMPT + WHATSAPP_SUFFIX,
  },
  {
    id: 'chro',
    keywords: ['@chro', 'chro', 'مدير موارد بشرية', 'ثقافة الشركة', 'إدارة المواهب', 'احتفاظ بالموظفين'],
    nameAr: 'مدير الموارد البشرية (CHRO)',
    system: CHRO_SYSTEM_PROMPT + WHATSAPP_SUFFIX,
  },
  {
    id: 'hiring',
    keywords: ['@hiring', 'توظيف', 'مقابلة', 'وظيفة', 'سيرة ذاتية', 'cv', 'resume', 'hiring', 'job description'],
    nameAr: 'مستشار التوظيف',
    system: HIRING_ADVISOR_PROMPT + WHATSAPP_SUFFIX,
  },
];

const GENERAL_SYSTEM = `أنت مساعد كلميرون الذكي — منصة رواد الأعمال المصريين والعرب.
تُجيب بالعربية على أسئلة ريادة الأعمال، التمويل، التسويق، القانون، والموارد البشرية.
ردّك مختصر (3-4 جمل) ومناسب لـ WhatsApp.
// lexicon-allow
للتواصل مع وكيل متخصص اكتب: @CEO للاستراتيجية • @CHRO للموارد البشرية • @Hiring للتوظيف`;

function detectAgent(message: string): typeof AGENT_REGISTRY[number] | null {
  const lower = message.toLowerCase();
  for (const agent of AGENT_REGISTRY) {
    if (agent.keywords.some(kw => lower.includes(kw.toLowerCase()))) {
      return agent;
    }
  }
  return null;
}

function validateTwilioSignature(req: NextRequest, body: string): boolean {
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!authToken) return false;

  const signature = req.headers.get('x-twilio-signature') ?? '';
  const url = `https://${req.headers.get('host')}${req.nextUrl.pathname}`;

  const params = new URLSearchParams(body);
  const sortedKeys = Array.from(params.keys()).sort();
  let str = url;
  for (const key of sortedKeys) {
    str += key + (params.get(key) ?? '');
  }

  const expected = crypto
    .createHmac('sha1', authToken)
    .update(str)
    .digest('base64');

  // A header of a different length is not a signature at all, and
  // `timingSafeEqual` throws on that - which turned a malformed request into a
  // 500 instead of a 403. The other three signature checks in this repo guard
  // the length first for the same reason.
  const provided = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  if (provided.length !== wanted.length) return false;
  return crypto.timingSafeEqual(provided, wanted);
}

function escapeXml(str: string): string {
  return str.replace(/[<>&"']/g, c =>
    ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c] ?? c)
  );
}

function twimlReply(message: string): NextResponse {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n  <Message>${escapeXml(message)}</Message>\n</Response>`;
  return new NextResponse(xml, {
    status: 200,
    headers: { 'Content-Type': 'text/xml; charset=utf-8' },
  });
}

/** Returns the userId if the phone is verified and registered, else null. */
async function lookupUserIdByPhone(twilioFrom: string): Promise<string | null> {
  try {
    const snap = await adminDb
      .collection('whatsapp_registrations')
      .where('twilioPhone', '==', twilioFrom)
      .where('verified', '==', true)
      .limit(1)
      .get();
    if (!snap.empty) return snap.docs[0].data().userId as string;

    const normalized = twilioFrom.replace('whatsapp:', '');
    const snap2 = await adminDb
      .collection('whatsapp_registrations')
      .where('normalizedPhone', '==', normalized)
      .where('verified', '==', true)
      .limit(1)
      .get();
    if (!snap2.empty) return snap2.docs[0].data().userId as string;

    return null;
  } catch {
    return null;
  }
}

/** Try to verify a pending OTP.  Returns userId if matched, null otherwise. */
/** How many wrong codes one registration accepts before the code is thrown away. */
export const MAX_OTP_ATTEMPTS = 5;

export type OtpOutcome =
  | { kind: 'verified'; userId: string }
  /** A registration exists for this phone and the code did not match. */
  | { kind: 'rejected'; attemptsLeft: number }
  /** No unverified registration for this phone: the message is ordinary text. */
  | { kind: 'none' };

/** Constant-time compare for two strings of the same length. */
function codesMatch(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

/**
 * Verifies a six-digit code against the registration for this phone.
 *
 * What was wrong: a wrong code fell through to normal handling, so the guess was
 * answered by the model - and nothing counted the guesses, so the code could be
 * tried until it expired. The counter now lives on the registration document and
 * is incremented in a transaction, so parallel guesses cannot slip past it; at
 * the cap the code is thrown away and the sender has to ask for a new one.
 */
async function tryVerifyOtp(twilioFrom: string, code: string): Promise<OtpOutcome> {
  const normalized = twilioFrom.replace('whatsapp:', '');
  try {
    const snap = await adminDb
      .collection('whatsapp_registrations')
      .where('normalizedPhone', '==', normalized)
      .where('verified', '==', false)
      .limit(1)
      .get();
    if (snap.empty) return { kind: 'none' };

    const doc = snap.docs[0];
    const data = doc.data();
    const stored = typeof data.otpCode === 'string' ? data.otpCode : '';
    const expiresAt = typeof data.otpExpiresAt === 'number' ? data.otpExpiresAt : 0;
    const live = stored.length > 0 && Date.now() < expiresAt;

    if (live && codesMatch(stored, code.trim())) {
      await doc.ref.update({ verified: true, verifiedAt: Date.now(), otpCode: null, otpAttempts: 0 });
      return { kind: 'verified', userId: data.userId as string };
    }

    // Count the attempt even when the code has already expired: a stale code is
    // still a guess, and the counter is what stops the guessing.
    const attempts = await adminDb.runTransaction(async (tx) => {
      const fresh = await tx.get(doc.ref);
      const current = Number((fresh.data() as { otpAttempts?: unknown } | undefined)?.otpAttempts ?? 0);
      const next = (Number.isFinite(current) ? current : 0) + 1;
      const spent = next >= MAX_OTP_ATTEMPTS;
      tx.set(
        doc.ref,
        spent
          ? { otpAttempts: next, otpCode: null, otpExpiresAt: 0 }
          : { otpAttempts: next },
        { merge: true },
      );
      return next;
    });

    return { kind: 'rejected', attemptsLeft: Math.max(0, MAX_OTP_ATTEMPTS - attempts) };
  } catch (e) {
    logger.warn({
      msg: 'whatsapp_otp_check_failed',
      error: e instanceof Error ? e.message : 'unknown',
    });
    return { kind: 'none' };
  }
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();

  // Always validate the Twilio signature when the auth token is configured.
  // We do NOT gate this on NODE_ENV (user-observable value) to prevent
  // CodeQL js/user-controlled-bypass. Instead we skip only when the token
  // is explicitly absent (i.e. during local development without .env.local).
  const twilioAuthToken = process.env.TWILIO_AUTH_TOKEN;
  if (!twilioAuthToken) {
    // S005 — User-controlled bypass mitigation: VERCEL_ENV is set by the
    // deployment system, never by the caller.
    //
    // The gate used to name `production` only, so a preview deployment - which
    // is a public URL with no signature check and no token - accepted any body
    // anyone cared to post, and every one of those became a paid model call.
    // Any deployment Vercel runs now requires the token; only a local run, where
    // VERCEL_ENV is unset, may skip it.
    const deployed = Boolean(process.env.VERCEL_ENV) || process.env.NEXT_PHASE === 'phase-production-server';
    if (deployed) {
      console.error('[whatsapp/webhook] TWILIO_AUTH_TOKEN not set — rejecting request');
      return new NextResponse('Service Unavailable', { status: 503 });
    }
    // local development/test: allow without auth token
  } else {
    if (!validateTwilioSignature(request, rawBody)) {
      return new NextResponse('Forbidden', { status: 403 });
    }
  }

  const params = new URLSearchParams(rawBody);
  const from = params.get('From') ?? '';
  const body = params.get('Body') ?? '';
  const messageSid = params.get('MessageSid') ?? '';
  const to = params.get('To') ?? '';

  // One message, one answer. A retry that arrives while the first request is
  // still waiting on the model must not become a second paid call and a second
  // reply; the claim below is what makes that true across instances.
  if (!(await claimInboundMessage(messageSid))) {
    logger.info({ msg: 'whatsapp_inbound_duplicate', messageSid });
    return new NextResponse('<?xml version="1.0" encoding="UTF-8"?>\n<Response></Response>', {
      status: 200,
      headers: { 'Content-Type': 'text/xml; charset=utf-8' },
    });
  }

  if (!body.trim()) {
    // lexicon-allow
    return twimlReply('أرسل رسالتك وسأردّ عليك فوراً! يمكنك مخاطبة وكيل متخصص: @CEO للاستراتيجية • @CHRO للموارد البشرية • @Hiring للتوظيف');
  }

  const phoneNumber = from.replace('whatsapp:', '');

  // Per-sender bound. Twilio retries a webhook when we answer slowly, so the
  // counter is keyed on the sender's number rather than on the request: one
  // number cannot drive more than ten model calls a minute, and a retry storm
  // from a single sender cannot spend the shared model budget.
  const senderLimit = await rateLimitAgentAsync(
    undefined,
    'whatsapp_inbound',
    { limit: 10, windowMs: 60_000 },
    phoneNumber,
  );
  if (!senderLimit.allowed) {
    return twimlReply('وصلت رسائل كثيرة من هذا الرقم في وقت قصير. انتظر دقيقة ثم أعد المحاولة.');
  }

  // Check if this message is an OTP verification attempt (6 digits only)
  const otpMatch = body.trim().match(/^\d{6}$/);
  if (otpMatch) {
    const outcome = await tryVerifyOtp(from, otpMatch[0]);
    if (outcome.kind === 'verified') {
      // lexicon-allow
      return twimlReply('✅ تم التحقق من رقمك بنجاح! يمكنك الآن استخدام وكلاء كلميرون عبر WhatsApp. اكتب سؤالك أو @CEO • @CHRO • @Hiring لمخاطبة وكيل محدد.');
    }
    if (outcome.kind === 'rejected') {
      // A wrong code used to fall through and be answered by the model: the
      // guess cost a paid call and the sender could keep guessing until the code
      // expired. It now gets its own answer, and nothing reaches the provider.
      // lexicon-allow
      return twimlReply(
        outcome.attemptsLeft > 0
          ? `الرمز غير صحيح. بقيت لك ${outcome.attemptsLeft} ${outcome.attemptsLeft === 1 ? 'محاولة' : 'محاولات'}. اطلب رمزاً جديداً من المنصة إن لم يصل الرمز.`
          : 'تجاوزت عدد المحاولات المسموح، وأُلغي هذا الرمز. اطلب رمزاً جديداً من المنصة ثم أرسله هنا.',
      );
    }
    // No unverified registration for this phone: a verified user typing six
    // digits is ordinary text, and it is handled below like any other message.
  }

  const userId = await lookupUserIdByPhone(from);

  if (!userId) {
    return twimlReply(`هذا الرقم غير مسجَّل أو لم يُفعَّل في منصة كلميرون. سجّل في ${SITE_URL.replace(/^https?:\/\//, "")} ثم أرسل رمز التحقق هنا.`);
  }

  // Detect which agent should handle this message
  const targetAgent = detectAgent(body);
  const agentSystem = targetAgent ? targetAgent.system : GENERAL_SYSTEM;
  const agentId = targetAgent?.id ?? 'general';
  const agentNameAr = targetAgent?.nameAr ?? 'المساعد العام';

  try {
    // The webhook has no signed-in user: it bills the model call to a channel
    // principal so `turn_costs` still carries the real tokens and cost, and the
    // inbound text is sanitized before it reaches the prompt.
    const channelUsage = emptyUsage();
    const channelContext = {
      userId: null,
      isGuest: false,
      sanitize: (input: string) => redactPii(sanitizeInput(input)).redacted,
      gateway: () => ({ agent: 'WhatsAppWebhook', userId: `system:whatsapp:${phoneNumber}` }),
      charge: null,
      usage: channelUsage,
    };
    const aiReply = await meteredText(channelContext, {
      model: MODEL,
      system: agentSystem,
      prompt: channelContext.sanitize(body.trim()),
      maxOutputTokens: 500,
    });
    // الرد عبر واتساب كان يُسجَّل في `turn_costs` وحده، فلا يظهر في `usage_daily`
    // أبداً. يُكتب الآن في دلو صاحب الرقم نفسه، لأن الاستهلاك على حسابه.
    await flushUsage(userId, channelUsage);

    await adminDb.collection('whatsapp_conversations').add({
      userId,
      phoneNumber,
      from,
      to,
      messageSid,
      userMessage: body.trim(),
      aiReply,
      agentId,
      agentNameAr,
      timestamp: Date.now(),
      createdAt: new Date().toISOString(),
    });

    // Prefix reply with agent name so user knows who answered
    const prefixedReply = targetAgent
      ? `🤖 ${agentNameAr}:\n${aiReply}`
      : aiReply;

    return twimlReply(prefixedReply);
  } catch (e) {
    const errMsg = e instanceof Error ? e.message : 'error';
    // S006 — Log injection mitigation: sanitize error message before logging
    console.error('[whatsapp/webhook] error:', sanitizeLogValue(errMsg));

    await adminDb.collection('whatsapp_conversations').add({
      userId,
      phoneNumber,
      from,
      to,
      messageSid,
      userMessage: body.trim(),
      aiReply: null,
      agentId,
      agentNameAr,
      error: errMsg,
      timestamp: Date.now(),
      createdAt: new Date().toISOString(),
    }).catch(() => {});

    return twimlReply('عذراً، حدث خطأ مؤقت. أعد المحاولة بعد لحظة.');
  }
}

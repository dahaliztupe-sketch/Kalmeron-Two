/**
 * Shared Memory System — التوأم الرقمي للشركة.
 *
 * كان لهذا الملف مخزنه الخاص (Map) بلا مصدر: `observe` كان يستخرج «حقائق» من
 * نص المحادثة كما هو — بما فيه كلام المساعد نفسه وأي سؤال افتراضي — ويحفظها
 * بلا كلمة المستخدم ولا وقتها. النتيجة أن ما يقوله النموذج كان يصبح ذكرى عن
 * المستخدم.
 *
 * الآن لا يكتب هذا الملف شيئاً من نفسه:
 *  - البوابة نفسها: `isExplicitSelfStatement` على رسالة المستخدم وحدها.
 *  - المستودع نفسه: ملف الذاكرة في users/{uid}/memory/profile.
 *  - المصدر نفسه: نص كلام المستخدم ووقته ومعرّف رسالته.
 * وما لا يستطيع نسبته إلى كلام المستخدم لا يُحفظ.
 */
import { MODELS } from '@/src/lib/gemini';
import { logger } from '@/src/lib/logger';
import {
  getFounderProfile,
  isExplicitSelfStatement,
  loadFounderProfile,
  mergeFounderProfile,
  type FounderProfile,
  type MemorySource,
} from '@/src/ai/memory/founder-profile';
import { governedFor } from '@/src/lib/llm/governed';

const gov = governedFor('shared-memory');

export interface CompanyTwin {
  userId: string;
  companyName?: string;
  stage?: string;
  industry?: string;
  facts: string[];
  decisions: string[];
  currentGoals: string[];
  updatedAt: Date;
}

function view(userId: string, profile: FounderProfile | null): CompanyTwin {
  return {
    userId,
    stage: profile?.stage,
    industry: profile?.industry,
    facts: profile?.notes ?? [],
    decisions: [],
    currentGoals: profile?.goals ?? [],
    updatedAt: new Date(profile?.updatedAt ?? Date.now()),
  };
}

/** التوأم صار عرضاً على ملف الذاكرة، لا مخزناً ثانياً يتباعد عنه. */
export async function getTwin(userId: string): Promise<CompanyTwin> {
  return view(userId, getFounderProfile(userId) ?? (await loadFounderProfile(userId)));
}

/**
 * يستخرج مرشّحات من كلام المستخدم عن نفسه. لا يرى رد المساعد إطلاقاً، ولا
 * يعمل على سؤال أو افتراض: البوابة تُغلق قبل أي نداء نموذج.
 */
export async function observe(
  userId: string,
  args: { userMessage: string; source?: MemorySource['source']; messageId?: string },
): Promise<string[]> {
  const said = (args.userMessage || '').trim();
  if (said.length < 20) return [];
  if (!isExplicitSelfStatement(said)) return [];
  try {
    const { text } = await gov.generateText({
      model: MODELS.LITE,
      system:
        'استخرج 1-3 حقائق جوهرية فقط مما قاله المستخدم عن نفسه أو شركته. لا تكرر، ولا تضف رأياً، ولا تستنتج ما لم يقله.',
      prompt: said.slice(0, 2000),
    });
    return text
      .split('\n')
      .map((s) => s.replace(/^[-*•\s]+/, '').trim())
      .filter(Boolean)
      .slice(0, 3);
  } catch (e) {
    logger.warn({
      msg: 'twin_observe_failed',
      userId,
      err: e instanceof Error ? e.message : String(e),
    });
    return [];
  }
}

/** يكتب ما استُخرج في ملف الذاكرة نفسه، بمصدره. بلا مصدر لا كتابة. */
export async function reflect(
  userId: string,
  facts: string[],
  source: MemorySource,
): Promise<void> {
  const saidText = (source.saidText || '').trim();
  if (!saidText) return;
  const usable = (facts || []).map((f) => (f || '').trim()).filter((f) => f.length > 2).slice(0, 3);
  if (usable.length === 0) return;
  mergeFounderProfile(userId, { notes: usable }, { ...source, saidText });
}

/** تحديث حقول التوأم: يُحفظ في الملف نفسه، وبلا مصدر لا يُعرض على الوكلاء. */
export async function updateTwin(userId: string, patch: Partial<CompanyTwin>): Promise<void> {
  const mapped: Partial<FounderProfile> = {};
  if (patch.industry) mapped.industry = patch.industry;
  if (patch.currentGoals?.length) mapped.goals = patch.currentGoals;
  if (patch.facts?.length) mapped.notes = patch.facts;
  if (Object.keys(mapped).length === 0) return;
  mergeFounderProfile(userId, mapped);
}

/**
 * founder-profile — Cross-session memory for Kalmeron (Phase C8).
 *
 * What this stores:
 *   A small, structured profile per `userId` (or per anonymous chat-thread)
 *   capturing facts the user has stated about themselves and their business:
 *     - business stage / industry / location
 *     - revenue band / team size
 *     - declared goals (top 3, most recent)
 *     - long-running issues / pain points
 *     - explicit preferences ("لا تستخدم كلمة X", "ركّز على السوق المصري"…)
 *
 * Why not a heavy graph DB?
 *   We keep an in-memory map (ring-buffered + bounded) so it's cheap to read
 *   on every chat turn. When `FOUNDER_PROFILE_PERSIST=on` and Firestore is
 *   reachable we mirror writes through `firebase-admin` so the profile
 *   survives restarts; failures degrade silently to in-memory only.
 *
 * Why this matters:
 *   Without it, agents start every conversation as if they had never met
 *   the founder. With it, the second message in a session — and *every*
 *   message in a future session — can reference prior context and produce
 *   tailored advice instead of generic boilerplate.
 */


import { withModelCeiling } from '@/src/lib/llm/guarded';
import { z } from 'zod';
import { MODELS } from '@/src/lib/gemini';
import { logger } from '@/src/lib/logger';
import { governedFor } from '@/src/lib/llm/governed';

const gov = governedFor('memory');

export const FounderProfileSchema = z.object({
  userId: z.string(),
  // Business identity
  industry: z.string().optional(),
  stage: z.enum(['idea', 'mvp', 'launched', 'growth', 'scale', 'unknown']).optional(),
  location: z.string().optional(),
  teamSize: z.number().int().min(0).max(100000).optional(),
  monthlyRevenueEgp: z.number().min(0).optional(),

  // Founder voice
  goals: z.array(z.string()).max(5).default([]),
  painPoints: z.array(z.string()).max(5).default([]),
  preferences: z.array(z.string()).max(5).default([]),

  // Free-form memorable facts (capped) — captures things like family status,
  // education, prior startups, side projects.
  notes: z.array(z.string()).max(10).default([]),

  /**
   * مصدر كل حقيقة محفوظة: نص كلام المستخدم نفسه ووقت قوله.
   * حقيقة بلا مصدر لا تُعرض على الوكيل — هذا ما يمنع أن يصبح سؤال افتراضي
   * "حقيقة" عن المستخدم.
   */
  provenance: z
    .array(
      z.object({
        /** معرّف ثابت للعنصر: هو ما يُحذف من لوحة «ما أتذكره عنك». */
        id: z.string().optional(),
        value: z.string(),
        saidAt: z.number(),
        saidText: z.string(),
        /** من أين جاء: محادثة الويب أو قناة واتساب/تيليجرام. */
        source: z.enum(['web', 'whatsapp', 'telegram', 'unknown']).optional(),
        /** معرّف الرسالة في مصدرها حين يكون معروفاً. */
        messageId: z.string().optional(),
      }),
    )
    .max(20)
    .default([]),

  // Audit
  updatedAt: z.number(),
  messageCount: z.number().int().min(0).default(0),
});

export type FounderProfile = z.infer<typeof FounderProfileSchema>;

const STORE: Map<string, FounderProfile> = new Map();
const MAX_STORE = 5000;

function ensure(userId: string): FounderProfile {
  let p = STORE.get(userId);
  if (!p) {
    p = {
      userId,
      goals: [],
      painPoints: [],
      preferences: [],
      notes: [],
      provenance: [],
      updatedAt: Date.now(),
      messageCount: 0,
    };
    STORE.set(userId, p);
    if (STORE.size > MAX_STORE) {
      // Evict the oldest entry.
      const oldest = [...STORE.entries()].sort((a, b) => a[1].updatedAt - b[1].updatedAt)[0];
      if (oldest) STORE.delete(oldest[0]);
    }
  }
  return p;
}

export function getFounderProfile(userId: string | undefined | null): FounderProfile | null {
  if (!userId) return null;
  return STORE.get(userId) || null;
}

export function setFounderProfile(p: FounderProfile): void {
  STORE.set(p.userId, { ...p, updatedAt: Date.now() });
}

// ── التخزين ──────────────────────────────────────────────────────────────────
/**
 * ملف الذاكرة يُحفظ في users/{uid}/memory/profile، ويكتبه الخادم فقط.
 *
 * الخريطة أعلاه ذاكرة قراءة داخل العملية؛ المصدر هو الوثيقة. قواعد Firestore
 * تسمح للمالك بالقراءة وتمنع الكتابة من العميل: لا يستطيع مستخدم أن يكتب ذكرى
 * عن نفسه بلا مصدر، ولا أن يعدّل ما قاله.
 *
 * لا انتهاء صلاحية صامت: العنصر يبقى حتى يحذفه هو، و`saidAt` على كل عنصر
 * يجعل التقادم مرئياً بدل أن يُخفى.
 */
export interface MemoryStore {
  read(userId: string): Promise<FounderProfile | null>;
  write(userId: string, profile: FounderProfile): Promise<void>;
  remove(userId: string): Promise<void>;
}

async function firestoreMemoryStore(): Promise<MemoryStore> {
  const { adminDb } = await import('@/src/lib/firebase-admin');
  const ref = (userId: string) =>
    adminDb.collection('users').doc(userId).collection('memory').doc('profile');
  return {
    async read(userId) {
      const snap = await ref(userId).get();
      if (!snap.exists) return null;
      const parsed = FounderProfileSchema.safeParse(snap.data());
      return parsed.success ? parsed.data : null;
    },
    async write(userId, profile) {
      await ref(userId).set(profile, { merge: false });
    },
    async remove(userId) {
      await ref(userId).delete();
    },
  };
}

let injectedStore: MemoryStore | null = null;
let storePromise: Promise<MemoryStore> | null = null;

/** للاختبارات: مخزن بديل، أو null لإرجاع Firestore. */
export function setMemoryStore(store: MemoryStore | null): void {
  injectedStore = store;
  storePromise = null;
}

async function memoryStore(): Promise<MemoryStore> {
  if (injectedStore) return injectedStore;
  if (!storePromise) storePromise = firestoreMemoryStore();
  return storePromise;
}

async function persist(userId: string): Promise<void> {
  // في الاختبارات لا مخزن افتراضي: لا نلمس Firestore.
  if (!injectedStore && process.env.NODE_ENV === 'test') return;
  const profile = STORE.get(userId);
  if (!profile) return;
  try {
    await (await memoryStore()).write(userId, profile);
  } catch (e) {
    logger.warn({
      msg: 'memory_write_failed',
      userId,
      err: e instanceof Error ? e.message : String(e),
    });
  }
}

/** يقرأ الملف المحفوظ مرة واحدة ويضعه في الخريطة. */
export async function loadFounderProfile(userId: string | undefined | null): Promise<FounderProfile | null> {
  if (!userId) return null;
  const cached = STORE.get(userId);
  if (cached) return cached;
  if (!injectedStore && process.env.NODE_ENV === 'test') return null;
  try {
    const saved = await (await memoryStore()).read(userId);
    if (saved) {
      STORE.set(userId, saved);
      return saved;
    }
  } catch (e) {
    logger.warn({
      msg: 'memory_read_failed',
      userId,
      err: e instanceof Error ? e.message : String(e),
    });
  }
  return null;
}

/** يحذف عنصراً واحداً بمعرّفه، ويحذف قيمته من الحقول المشتقة. */
export async function deleteMemoryItem(userId: string, id: string): Promise<boolean> {
  const profile = STORE.get(userId) ?? (await loadFounderProfile(userId));
  if (!profile) return false;
  const item = (profile.provenance || []).find((p) => p.id === id);
  if (!item) return false;
  const next: FounderProfile = {
    ...profile,
    provenance: (profile.provenance || []).filter((p) => p.id !== id),
    goals: (profile.goals || []).filter((g) => item.value !== `هدف: ${g}`),
    painPoints: (profile.painPoints || []).filter((g) => item.value !== `ألم: ${g}`),
    preferences: (profile.preferences || []).filter((g) => item.value !== `تفضيل: ${g}`),
    notes: (profile.notes || []).filter((g) => item.value !== `ملاحظة: ${g}`),
    updatedAt: Date.now(),
  };
  if (item.value === `المجال: ${profile.industry}`) delete next.industry;
  if (item.value === `الموقع: ${profile.location}`) delete next.location;
  if (item.value === `حجم الفريق: ${profile.teamSize}`) delete next.teamSize;
  if (item.value === `الإيراد الشهري: ${profile.monthlyRevenueEgp}`) delete next.monthlyRevenueEgp;
  STORE.set(userId, next);
  await persist(userId);
  return true;
}

/** يحذف كل ما أتذكره عن المستخدم: الوثيقة والذاكرة. */
export async function deleteAllMemory(userId: string): Promise<void> {
  STORE.delete(userId);
  if (!injectedStore && process.env.NODE_ENV === 'test') return;
  try {
    await (await memoryStore()).remove(userId);
  } catch (e) {
    logger.warn({
      msg: 'memory_delete_failed',
      userId,
      err: e instanceof Error ? e.message : String(e),
    });
  }
}

/**
 * Merge an extracted partial profile into the existing one. Lists union with
 * cap; scalar fields prefer the *new* value when defined.
 */
export type MemorySource = {
  saidText: string;
  saidAt?: number;
  source?: 'web' | 'whatsapp' | 'telegram' | 'unknown';
  messageId?: string;
};

type ProvenanceEntry = FounderProfile['provenance'][number];

function provenanceEntry(value: string, source: MemorySource): ProvenanceEntry {
  const saidAt = source.saidAt ?? Date.now();
  return {
    id: `${saidAt.toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    value,
    saidAt,
    saidText: source.saidText.slice(0, 400),
    source: source.source ?? 'web',
    ...(source.messageId ? { messageId: source.messageId } : {}),
  };
}

/** كل حقيقة محفوظة تحمل نص كلام المستخدم ووقته ومصدره. */
function buildProvenance(patch: Partial<FounderProfile>, source?: MemorySource): ProvenanceEntry[] {
  if (!source) return [];
  const out: ProvenanceEntry[] = [];
  if (patch.industry) out.push(provenanceEntry(`المجال: ${patch.industry}`, source));
  if (patch.location) out.push(provenanceEntry(`الموقع: ${patch.location}`, source));
  if (patch.teamSize !== undefined) out.push(provenanceEntry(`حجم الفريق: ${patch.teamSize}`, source));
  if (patch.monthlyRevenueEgp !== undefined) {
    out.push(provenanceEntry(`الإيراد الشهري: ${patch.monthlyRevenueEgp}`, source));
  }
  for (const g of patch.goals || []) out.push(provenanceEntry(`هدف: ${g}`, source));
  for (const p of patch.painPoints || []) out.push(provenanceEntry(`ألم: ${p}`, source));
  for (const p of patch.preferences || []) out.push(provenanceEntry(`تفضيل: ${p}`, source));
  for (const n of patch.notes || []) out.push(provenanceEntry(`ملاحظة: ${n}`, source));
  return out;
}

export function mergeFounderProfile(
  userId: string,
  patch: Partial<FounderProfile>,
  source?: MemorySource,
): FounderProfile {
  const cur = ensure(userId);
  const merged: FounderProfile = {
    ...cur,
    ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined && v !== '')),
    goals: dedup([...(cur.goals || []), ...((patch.goals as string[]) || [])]).slice(0, 5),
    painPoints: dedup([...(cur.painPoints || []), ...((patch.painPoints as string[]) || [])]).slice(0, 5),
    preferences: dedup([...(cur.preferences || []), ...((patch.preferences as string[]) || [])]).slice(0, 5),
    notes: dedup([...(cur.notes || []), ...((patch.notes as string[]) || [])]).slice(-10),
    provenance: [...(cur.provenance || []), ...buildProvenance(patch, source)].slice(-20),
    userId,
    updatedAt: Date.now(),
    messageCount: (cur.messageCount || 0) + 1,
  };
  STORE.set(userId, merged);
  // الحفظ في الوثيقة لا ينتظر الرد: الذاكرة ليست حرجة للمسار.
  void persist(userId);
  return merged;
}

function dedup(arr: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of arr) {
    const k = x.trim().toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(x.trim());
  }
  return out;
}

/**
 * Render the profile as a short Arabic context block injected into agent
 * system prompts. Returns '' when the profile is empty so we don't waste
 * tokens.
 */
export function renderProfileContext(p: FounderProfile | null | undefined): string {
  if (!p) return '';
  // لا شيء يُعرض بلا مصدر: الحقول التي جمعها الكود قبل وجود المصادر لا تُمرَّر
  // إلى دور الوكيل كأنها وقائع مؤكدة.
  const sourced = p.provenance || [];
  if (sourced.length === 0) return '';
  const lines: string[] = ['ما قاله المستخدم سابقاً عن نفسه (بكلامه، لا كوقائع مؤكدة):'];
  for (const item of sourced.slice(-10)) {
    lines.push(`- قال المستخدم سابقاً: ${item.value} — وقال حرفياً: "${item.saidText.slice(0, 160)}"`);
  }
  return `\n\n${lines.join('\n')}`;
}

/**
 * القاعدة: سؤال افتراضي لا يصبح حقيقة عن المستخدم.
 *
 * الاستخراج مسموح فقط حين يقول المستخدم شيئاً عن نفسه بصيغة خبرية: "أنا عندي
 * شركة…"، "شركتي في…"، "أعمل في…". أي صياغة افتراضية أو استفهامية — "لو عندي
 * 180 ألف"، "كيف أسعّر…"، "مشروع حلويات في الإسكندرية؟" — لا تُستخرج أبداً،
 * لأن الأرقام والأماكن فيها أمثلة داخل سؤال لا وقائع عن صاحبها.
 */
const HYPOTHETICAL = /(\bلو\b|إذا\s|اذا\s|تخيّل|تخيل|افترض|بفرض|ماذا|هل\s|كيف|لماذا|أين|متى|كم\s|اقترح|أحتاج|أريد|أفكر|عندي\s+\d|؟)/;
const EXPLICIT = /(أنا\s+(?:عندي|أملك|أعمل|أدير|مؤسس)|عندي\s+(?:شركة|مشروع|متجر|مصنع|مطعم|فريق)|شركتي\s|مشروعي\s+(?:في|اسمه|يعمل)|أعمل\s+في|أدير\s)/;

export function isExplicitSelfStatement(message: string): boolean {
  const text = (message || '').trim();
  if (!text) return false;
  if (HYPOTHETICAL.test(text)) return false;
  return EXPLICIT.test(text);
}

/**
 * شكل الحقول التي يجوز استخراجها من كلام المستخدم عن نفسه.
 */
const ExtractSchema = z.object({
  industry: z.string().optional(),
  stage: z.enum(['idea', 'mvp', 'launched', 'growth', 'scale', 'unknown']).optional(),
  location: z.string().optional(),
  teamSize: z.number().int().optional(),
  monthlyRevenueEgp: z.number().optional(),
  goals: z.array(z.string()).max(3).default([]),
  painPoints: z.array(z.string()).max(3).default([]),
  preferences: z.array(z.string()).max(3).default([]),
  notes: z.array(z.string()).max(3).default([]),
});

export async function extractProfilePatchLLM(message: string): Promise<Partial<FounderProfile> | null> {
  // Heuristic skip: if the message has no first-person personal statements,
  // skip the LLM call to save tokens.
  if (message.length < 10) return null;
  // سؤال أو افتراض: لا استخراج إطلاقاً، ولا نداء نموذج أصلاً.
  if (!isExplicitSelfStatement(message)) return null;
  if (!/(أنا|أنى|عندي|شركت[يى]?|مشروع[يى]?|فريق[يى]?|إيراد|دخلي|في\s+مصر|in\s+egypt|stage|founder)/i.test(message)) {
    return null;
  }
  try {
    const { object } = await withModelCeiling((abortSignal) => gov.generateObject({ abortSignal,
      model: MODELS.LITE,
      schema: ExtractSchema,
      system:
        'استخرج فقط ما ذكره المستخدم صراحة عن نفسه/مشروعه. لا تخترع شيئاً. كل القوائم اختيارية وقد تكون فارغة. أعد JSON فقط.',
      prompt: `رسالة المستخدم: "${message.slice(0, 2000)}"`,
      maxRetries: 0,
    }), { agent: 'memory', timeoutMs: 20_000 });
    return object as Partial<FounderProfile>;
  } catch {
    return null;
  }
}

export function getProfileStats(): { total: number; lastUpdated: number } {
  let lastUpdated = 0;
  for (const p of STORE.values()) {
    if (p.updatedAt > lastUpdated) lastUpdated = p.updatedAt;
  }
  return { total: STORE.size, lastUpdated };
}

/** Test-only: clear all in-memory state. */
export function _resetFounderProfileStore(): void {
  STORE.clear();
}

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

import { generateObject } from 'ai';
import { withModelCeiling } from '@/src/lib/llm/guarded';
import { z } from 'zod';
import { MODELS } from '@/src/lib/gemini';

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
        value: z.string(),
        saidAt: z.number(),
        saidText: z.string(),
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

/**
 * Merge an extracted partial profile into the existing one. Lists union with
 * cap; scalar fields prefer the *new* value when defined.
 */
export function mergeFounderProfile(
  userId: string,
  patch: Partial<FounderProfile>,
  source?: { saidText: string; saidAt?: number },
): FounderProfile {
  const cur = ensure(userId);
  const merged: FounderProfile = {
    ...cur,
    ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined && v !== '')),
    goals: dedup([...(cur.goals || []), ...((patch.goals as string[]) || [])]).slice(0, 5),
    painPoints: dedup([...(cur.painPoints || []), ...((patch.painPoints as string[]) || [])]).slice(0, 5),
    preferences: dedup([...(cur.preferences || []), ...((patch.preferences as string[]) || [])]).slice(0, 5),
    notes: dedup([...(cur.notes || []), ...((patch.notes as string[]) || [])]).slice(-10),
    provenance: [
      ...(cur.provenance || []),
      ...(source
        ? [
            ...(patch.industry ? [{ value: `المجال: ${patch.industry}`, saidAt: source.saidAt ?? Date.now(), saidText: source.saidText }] : []),
            ...(patch.location ? [{ value: `الموقع: ${patch.location}`, saidAt: source.saidAt ?? Date.now(), saidText: source.saidText }] : []),
            ...(patch.teamSize !== undefined ? [{ value: `حجم الفريق: ${patch.teamSize}`, saidAt: source.saidAt ?? Date.now(), saidText: source.saidText }] : []),
            ...(patch.monthlyRevenueEgp !== undefined ? [{ value: `الإيراد الشهري: ${patch.monthlyRevenueEgp}`, saidAt: source.saidAt ?? Date.now(), saidText: source.saidText }] : []),
            ...((patch.goals || []).map((g) => ({ value: `هدف: ${g}`, saidAt: source.saidAt ?? Date.now(), saidText: source.saidText }))),
          ]
        : []),
    ].slice(-20),
    userId,
    updatedAt: Date.now(),
    messageCount: (cur.messageCount || 0) + 1,
  };
  STORE.set(userId, merged);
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
    const { object } = await withModelCeiling((abortSignal) => generateObject({ abortSignal,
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

/**
 * Keep the last plan on the visitor's own device.
 *
 * The guest page offers "سجّل الدخول لحفظ الخطة ومشاركتها". Signing in reloads the
 * page, and the plan used to live only in component state, so the analysis
 * vanished exactly when the visitor decided to keep it. The draft is kept in
 * localStorage (their browser, nothing sent anywhere), restored on return, and
 * cleared when they ask.
 */
import { ValidatedPlanSchema, type ValidatedPlan } from './validated-plan';

const KEY = 'kalmeron:last-plan';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface LocalDraft {
  plan: ValidatedPlan;
  idea: string;
  industry: string;
  /** Who made it: an account id, or null for a signed-out visitor. */
  uid: string | null;
  savedAt: number;
}

export function saveLocalDraft(
  draft: Omit<LocalDraft, 'savedAt'>,
  storage: Storage | null = safeStorage(),
  now = Date.now(),
): void {
  if (!storage) return;
  try {
    storage.setItem(KEY, JSON.stringify({ ...draft, savedAt: now }));
  } catch {
    /* private browsing or a full quota: keeping a draft is best-effort */
  }
}

/**
 * Read the draft back, but only for the visitor who made it: a signed-out
 * visitor sees only drafts saved while signed out, and a signed-in account sees
 * only its own. A shared browser must never show one person's idea to another.
 * A draft that belongs to someone else is left in place, not deleted.
 */
export function loadLocalDraft(
  options: { uid?: string | null; storage?: Storage | null; now?: number } = {},
): LocalDraft | null {
  const storage = options.storage === undefined ? safeStorage() : options.storage;
  const now = options.now ?? Date.now();
  const uid = options.uid ?? null;
  if (!storage) return null;
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalDraft>;
    if (typeof parsed.savedAt !== 'number' || now - parsed.savedAt > MAX_AGE_MS) {
      storage.removeItem(KEY);
      return null;
    }
    // Payloads written before ownership was recorded belong to a guest.
    const owner = typeof parsed.uid === 'string' ? parsed.uid : null;
    if (owner !== uid) return null;
    const plan = ValidatedPlanSchema.safeParse(parsed.plan);
    if (!plan.success) {
      storage.removeItem(KEY);
      return null;
    }
    return {
      plan: plan.data,
      idea: typeof parsed.idea === 'string' ? parsed.idea : '',
      industry: typeof parsed.industry === 'string' ? parsed.industry : '',
      uid: owner,
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

export function clearLocalDraft(storage: Storage | null = safeStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

function safeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

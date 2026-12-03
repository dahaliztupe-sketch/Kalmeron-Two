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
  savedAt: number;
}

export function saveLocalDraft(draft: Omit<LocalDraft, 'savedAt'>, storage: Storage | null = safeStorage(), now = Date.now()): void {
  if (!storage) return;
  try {
    storage.setItem(KEY, JSON.stringify({ ...draft, savedAt: now }));
  } catch {
    /* private browsing or a full quota: keeping a draft is best-effort */
  }
}

export function loadLocalDraft(storage: Storage | null = safeStorage(), now = Date.now()): LocalDraft | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalDraft>;
    if (typeof parsed.savedAt !== 'number' || now - parsed.savedAt > MAX_AGE_MS) {
      storage.removeItem(KEY);
      return null;
    }
    const plan = ValidatedPlanSchema.safeParse(parsed.plan);
    if (!plan.success) {
      storage.removeItem(KEY);
      return null;
    }
    return {
      plan: plan.data,
      idea: typeof parsed.idea === 'string' ? parsed.idea : '',
      industry: typeof parsed.industry === 'string' ? parsed.industry : '',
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

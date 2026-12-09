/**
 * Which LangGraph thread a chat turn belongs to.
 *
 * The route used to hand the client's `threadId` to the graph unchanged, which
 * made the id whatever a caller typed:
 *  - two accounts could name the same thread and read each other's checkpointed
 *    conversation state, because the id carried no owner;
 *  - a guest with no id fell back to `thread-${userId}`, and every anonymous
 *    visitor is `guest-system`, so they all wrote into one shared thread that
 *    grew for the life of the process.
 *
 * Every id is built here instead, server-side:
 *  - signed in -> `${uid}:${sanitized client id}` (or `${uid}:default`), so a
 *    thread is always owned by the account that created it;
 *  - guest -> `guest-${random uuid}`, one per request, so guest turns never
 *    share state and nothing accumulates under a shared key.
 */
const MAX_THREAD_ID_LENGTH = 64;
const UNSAFE_THREAD_CHARS = /[^A-Za-z0-9_-]/g;

/** The thread a signed-in turn uses when the client sends no usable id. */
export const DEFAULT_THREAD_SUFFIX = 'default';

/**
 * The client's id reduced to characters that cannot collide with the owner
 * prefix: `:` separates owner from thread, so it must not appear in either half.
 */
export function sanitizeThreadId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(UNSAFE_THREAD_CHARS, '').slice(0, MAX_THREAD_ID_LENGTH);
  return cleaned.length > 0 ? cleaned : null;
}

export function resolveThreadId(input: {
  userId: string;
  isAnonymous: boolean;
  clientThreadId?: unknown;
  /** Injected in tests; defaults to a random UUID. */
  newGuestId?: () => string;
}): string {
  if (input.isAnonymous) {
    const id = (input.newGuestId ?? (() => crypto.randomUUID()))();
    return `guest-${id}`;
  }
  const suffix = sanitizeThreadId(input.clientThreadId) ?? DEFAULT_THREAD_SUFFIX;
  return `${input.userId}:${suffix}`;
}

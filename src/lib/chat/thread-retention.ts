/**
 * How many conversation threads the in-process checkpointer may keep.
 *
 * `MemorySaver` holds every thread it has ever seen until the process ends, and
 * the thread id comes from the request: a signed-in client that sends a fresh
 * id on every turn adds a checkpoint per turn, forever, in a serverless
 * instance that may live for hours. Trimming message history bounds one thread;
 * this bounds how many threads exist at all, oldest first.
 *
 * The eviction list is returned rather than acted on, so the policy is testable
 * without a checkpointer.
 */
export interface ThreadRetention {
  /** Record use of a thread; returns the ids that fell out of the window. */
  touch(threadId: string): string[];
  /** Drop an id that was deleted on purpose, so it is never counted twice. */
  forget(threadId: string): void;
  /** Ids currently held, oldest first. */
  retained(): string[];
  size(): number;
}

export function createThreadRetention(max: number): ThreadRetention {
  const order: string[] = [];
  const limit = Math.max(1, Math.floor(max));

  return {
    touch(threadId: string): string[] {
      const existing = order.indexOf(threadId);
      if (existing !== -1) order.splice(existing, 1);
      order.push(threadId);
      const evicted: string[] = [];
      while (order.length > limit) {
        const id = order.shift();
        if (id !== undefined) evicted.push(id);
      }
      return evicted;
    },
    forget(threadId: string): void {
      const existing = order.indexOf(threadId);
      if (existing !== -1) order.splice(existing, 1);
    },
    retained: () => [...order],
    size: () => order.length,
  };
}

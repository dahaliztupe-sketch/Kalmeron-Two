import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * A thread id belongs to the account that opened it.
 *
 * The route handed the client's `threadId` straight to LangGraph, so the id was
 * whatever a caller typed: two accounts could name the same thread and read each
 * other's checkpointed state, and every anonymous visitor fell back to
 * `thread-guest-system`, one shared thread that only ever grew. Threads are now
 * built server-side, guests get one per request, and the checkpointer is bounded
 * both per thread and in how many threads it keeps.
 */

vi.mock('@/src/lib/firebase-admin', () => ({
  adminDb: { collection: () => ({ doc: () => ({}) }), runTransaction: async () => true },
  adminAuth: { verifyIdToken: async () => ({ uid: 'verified-user' }) },
}));

import { sanitizeThreadId, resolveThreadId, DEFAULT_THREAD_SUFFIX } from '@/src/lib/chat/thread-scope';
import { createThreadRetention } from '@/src/lib/chat/thread-retention';

describe('sanitizeThreadId', () => {
  it('keeps a plain id', () => {
    expect(sanitizeThreadId('abc-123_XYZ')).toBe('abc-123_XYZ');
  });

  it('drops the owner separator, so a client cannot name another account', () => {
    expect(sanitizeThreadId('victim-uid:their-thread')).toBe('victim-uidtheir-thread');
  });

  it('rejects anything that is not a usable string', () => {
    expect(sanitizeThreadId(undefined)).toBeNull();
    expect(sanitizeThreadId(null)).toBeNull();
    expect(sanitizeThreadId(42)).toBeNull();
    expect(sanitizeThreadId('   ')).toBeNull();
    expect(sanitizeThreadId(':::')).toBeNull();
  });

  it('caps the length', () => {
    expect(sanitizeThreadId('a'.repeat(200))?.length).toBe(64);
  });
});

describe('resolveThreadId', () => {
  it('namespaces a signed-in thread with the uid', () => {
    expect(resolveThreadId({ userId: 'uid-1', isAnonymous: false, clientThreadId: 'thread-9' })).toBe(
      'uid-1:thread-9',
    );
  });

  it('gives the same client id in two accounts two different threads', () => {
    const a = resolveThreadId({ userId: 'uid-1', isAnonymous: false, clientThreadId: 'thread-9' });
    const b = resolveThreadId({ userId: 'uid-2', isAnonymous: false, clientThreadId: 'thread-9' });
    expect(a).not.toBe(b);
  });

  it('falls back to a per-user default when no usable id is sent', () => {
    expect(resolveThreadId({ userId: 'uid-1', isAnonymous: false })).toBe(`uid-1:${DEFAULT_THREAD_SUFFIX}`);
    expect(resolveThreadId({ userId: 'uid-1', isAnonymous: false, clientThreadId: ':::' })).toBe(
      `uid-1:${DEFAULT_THREAD_SUFFIX}`,
    );
  });

  it('gives every guest request its own thread, never a shared one', () => {
    const first = resolveThreadId({ userId: 'guest-system', isAnonymous: true, newGuestId: () => 'a' });
    const second = resolveThreadId({ userId: 'guest-system', isAnonymous: true, newGuestId: () => 'b' });
    expect(first).toBe('guest-a');
    expect(second).toBe('guest-b');
    expect(first).not.toBe(second);
  });

  it('ignores a guest-supplied thread id entirely', () => {
    const guest = resolveThreadId({
      userId: 'guest-system',
      isAnonymous: true,
      clientThreadId: 'shared-guest-thread',
      newGuestId: () => 'fresh',
    });
    expect(guest).toBe('guest-fresh');
  });
});

describe('thread retention', () => {
  it('keeps at most the cap and evicts the oldest first', () => {
    const retention = createThreadRetention(3);
    expect(retention.touch('a')).toEqual([]);
    expect(retention.touch('b')).toEqual([]);
    expect(retention.touch('c')).toEqual([]);
    expect(retention.touch('d')).toEqual(['a']);
    expect(retention.retained()).toEqual(['b', 'c', 'd']);
    expect(retention.size()).toBe(3);
  });

  it('refreshes a thread that is used again instead of evicting it', () => {
    const retention = createThreadRetention(2);
    retention.touch('a');
    retention.touch('b');
    retention.touch('a');
    expect(retention.touch('c')).toEqual(['b']);
    expect(retention.retained()).toEqual(['a', 'c']);
  });

  it('forgets an id that was deleted, so it is never evicted twice', () => {
    const retention = createThreadRetention(2);
    retention.touch('a');
    retention.touch('b');
    retention.forget('a');
    expect(retention.touch('c')).toEqual([]);
    expect(retention.retained()).toEqual(['b', 'c']);
  });
});

describe('wiring', () => {
  const route = readFileSync('app/api/chat/route.ts', 'utf8');
  const supervisor = readFileSync('src/ai/orchestrator/supervisor.ts', 'utf8');

  it('never hands the raw client thread id to the graph', () => {
    expect(route).not.toContain('thread_id: threadId');
    expect(route).not.toContain('thread-${userId}');
    expect(route).toContain('thread_id: scopedThreadId');
    expect(route).toContain('resolveThreadId({ userId, isAnonymous, clientThreadId: threadId })');
  });

  it('counts the thread before the turn and releases guest threads after it', () => {
    expect(route).toContain('noteThreadUse(scopedThreadId)');
    expect(route).toContain('if (isAnonymous) releaseThread(scopedThreadId)');
  });

  it('trims message history instead of appending forever', () => {
    expect(supervisor).toContain('reducer: (a, b) => a.concat(b).slice(-MAX_THREAD_MESSAGES)');
    expect(supervisor).toContain('MAX_THREAD_MESSAGES');
  });

  it('bounds how many threads the checkpointer keeps', () => {
    expect(supervisor).toContain('createThreadRetention(MAX_RETAINED_THREADS)');
    expect(supervisor).toContain('deleteThread(evicted)');
  });
});

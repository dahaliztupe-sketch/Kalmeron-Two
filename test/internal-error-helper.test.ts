import { describe, it, expect, vi } from 'vitest';
import { internalError } from '@/src/lib/http/internal-error';

/**
 * رد 500 لا يحمل رسالة الاستثناء: مسارات Firestore والمزوّد تكشف شكل ما تحت
 * التطبيق. الرمز ثابت، والسبب في السجل.
 */
vi.mock('@/src/lib/logger', () => {
  const stub: any = { info: () => {}, warn: () => {}, error: vi.fn(), debug: () => {} };
  stub.child = () => stub;
  return { logger: stub };
});

describe('internalError', () => {
  it('answers a fixed code and the status', async () => {
    const res = internalError('thing_failed', new Error('projects/x/databases: permission denied'));
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string; ref: string };
    expect(body.error).toBe('internal_error');
    expect(JSON.stringify(body)).not.toContain('permission denied');
  });

  it('answers a reference that the log line carries too', async () => {
    const { logger } = await import('@/src/lib/logger');
    const res = internalError('thing_failed', new Error('boom'));
    const body = (await res.json()) as { ref: string };
    expect(body.ref).toMatch(/^[0-9a-f]{8}$/);
    const last = (logger.error as unknown as { mock: { calls: unknown[][] } }).mock.calls.at(-1)?.[0] as {
      ref?: string;
    };
    expect(last.ref).toBe(body.ref);
  });

  it('logs the real reason with the event name', async () => {
    const { logger } = await import('@/src/lib/logger');
    internalError('thing_failed', new Error('boom'), { route: '/api/x' });
    expect((logger.error as unknown as { mock: { calls: unknown[][] } }).mock.calls.at(-1)?.[0]).toMatchObject({
      event: 'thing_failed',
      error: 'boom',
      route: '/api/x',
    });
  });

  it('handles a thrown non-Error', async () => {
    const res = internalError('thing_failed', 'just a string');
    expect(((await res.json()) as { error: string }).error).toBe('internal_error');
  });
});

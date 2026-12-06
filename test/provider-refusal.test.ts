import { describe, it, expect } from 'vitest';
import { providerRefusal } from '@/src/lib/llm/provider-refusal';

/**
 * A refusal must be recognisable from whatever shape the provider returns, so
 * that a 429 is never rendered to the user as a timeout or a connection fault.
 */
describe('providerRefusal', () => {
  it('reads a 429 status off the error', () => {
    const err = Object.assign(new Error('request failed'), { status: 429 });
    const r = providerRefusal(err);
    expect(r?.status).toBe(429);
  });

  it('reads quota wording even without a status', () => {
    const r = providerRefusal(new Error('You exceeded your current quota, please check your plan'));
    expect(r).not.toBeNull();
    expect(r?.reason).toContain('quota');
  });

  it('follows the cause chain', () => {
    const inner = Object.assign(new Error('RESOURCE_EXHAUSTED: quota exceeded'), { statusCode: 429 });
    const outer = new Error('council call failed');
    (outer as Error & { cause?: unknown }).cause = inner;
    const r = providerRefusal(outer);
    expect(r?.status).toBe(429);
  });

  it('reads a refusal out of a response body', () => {
    const err = Object.assign(new Error('api error'), {
      status: 429,
      responseBody: '{"error":{"code":429,"status":"RESOURCE_EXHAUSTED"}}',
    });
    expect(providerRefusal(err)?.status).toBe(429);
  });

  it('does not treat a timeout as a refusal', () => {
    const err = new Error('The operation was aborted due to timeout');
    err.name = 'TimeoutError';
    expect(providerRefusal(err)).toBeNull();
  });
});

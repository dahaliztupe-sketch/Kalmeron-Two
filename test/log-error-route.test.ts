import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/log-error/route';

/**
 * Client failures used to be `console.error` in the visitor's browser only, so
 * nothing ever collected them. This route is the zero-account sink: one clipped,
 * grep-able line in the server runtime logs per failure.
 */
function post(body: unknown, ip: string) {
  return new NextRequest('http://x/api/log-error', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  });
}

const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

function loggedLine(): string {
  const line = spy.mock.calls
    .map((call) => call.map(String).join(' '))
    .find((entry) => entry.includes('[client-error]'));
  if (!line) throw new Error('no [client-error] line was logged');
  return line;
}

afterEach(() => spy.mockClear());

describe('/api/log-error', () => {
  it('prints the failure as one line and answers 204', async () => {
    const res = await POST(
      post(
        {
          source: 'boundary:app-error',
          message: 'boom',
          url: 'https://app.example/x',
          stack: 'at a',
        },
        '10.0.0.1',
      ),
    );

    expect(res.status).toBe(204);
    const line = loggedLine();
    expect(line).toContain('"message":"boom"');
    expect(line).toContain('boundary:app-error');
    expect(line).toContain('https://app.example/x');
  });

  it('rejects a body without a message', async () => {
    const res = await POST(post({ source: 'auth:signInWithGoogle' }, '10.0.0.2'));
    expect(res.status).toBe(400);
  });

  it('clips a huge payload instead of logging megabytes', async () => {
    const res = await POST(post({ message: 'x'.repeat(9000), stack: 'y'.repeat(9000) }, '10.0.0.3'));
    expect(res.status).toBe(204);
    expect(loggedLine().length).toBeLessThan(9000);
  });
});

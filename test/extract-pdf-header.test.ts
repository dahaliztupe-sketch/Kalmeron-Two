import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * النوع المعلن والامتداد من العميل. ملف اسمه `x.pdf` ومحتواه HTML كان يمرّ
 * إلى `pdf-parse` في المسار الاحتياطي. الخمس بايتات الأولى هي الحكم.
 */
const state = vi.hoisted(() => ({ workerCalls: 0 }));

vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: { verifyIdToken: async () => ({ uid: 'user-1' }) },
}));

vi.mock('@/src/lib/security/rate-limit', () => ({
  rateLimit: () => ({ success: true, remaining: 10 }),
  rateLimitAgent: () => ({ allowed: true, remaining: 5, limit: 5 }),
  rateLimitResponse: () => new Response('{}', { status: 429 }),
}));

vi.mock('@/src/lib/pdf/python-worker-client', () => ({
  extractPdf: async () => {
    state.workerCalls += 1;
    return { ok: true, data: { text: 'hello', pageCount: 1, language: 'en', chunks: [] } };
  },
}));

vi.mock('pdf-parse', () => ({ default: async () => ({ text: 'fallback text' }) }));

function upload(bytes: Buffer, name: string, type: string) {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(bytes)], { type }), name);
  return new Request('http://localhost/api/extract-pdf', {
    method: 'POST',
    headers: { Authorization: 'Bearer token' },
    body: form,
  });
}

beforeEach(() => {
  state.workerCalls = 0;
  vi.resetModules();
});

describe('POST /api/extract-pdf', () => {
  it('extracts a file that really is a PDF', async () => {
    const { POST } = await import('@/app/api/extract-pdf/route');
    const res = await POST(upload(Buffer.from('%PDF-1.7\n...'), 'a.pdf', 'application/pdf') as never);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { text: string }).text).toBe('hello');
  });

  it('refuses HTML that carries a .pdf name and a pdf content type', async () => {
    const { POST } = await import('@/app/api/extract-pdf/route');
    const res = await POST(upload(Buffer.from('<html><script>alert(1)</script>'), 'x.pdf', 'application/pdf') as never);
    expect(res.status).toBe(415);
    // Neither parser saw it: the worker is not called and pdf-parse is not reached.
    expect(state.workerCalls).toBe(0);
  });

  it('refuses a PDF header that is not at the start of the file', async () => {
    const { POST } = await import('@/app/api/extract-pdf/route');
    const res = await POST(upload(Buffer.from('junk%PDF-1.7'), 'x.pdf', 'application/pdf') as never);
    expect(res.status).toBe(415);
  });
});

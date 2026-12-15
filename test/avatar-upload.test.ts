import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * صورة الحساب: تُكتب كـdata URL داخل وثيقة المستخدم، وحدّ الوثيقة ميجابايت.
 * قبل هذا التغيير كان المسار يقرأ أي حجم، ويأخذ النوع من العميل، ويكتبه كما هو.
 */
const db = vi.hoisted(() => ({ written: null as Record<string, unknown> | null }));

vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: { verifyIdToken: async () => ({ uid: 'user-1' }) },
  adminDb: {
    collection: () => ({
      doc: () => ({
        set: async (v: Record<string, unknown>) => {
          db.written = v;
        },
      }),
    }),
  },
}));

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x1a, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from([0x56, 0x50, 0x38, 0x20]),
]);

function form(bytes: Buffer, name: string, type: string): FormData {
  const f = new FormData();
  f.append('file', new Blob([new Uint8Array(bytes)], { type }), name);
  return f;
}

async function post(body: FormData | null, auth: string | null = 'Bearer token') {
  const { POST } = await import('@/app/api/user/avatar/route');
  const { NextRequest } = await import('next/server');
  const headers = new Headers();
  if (auth) headers.set('Authorization', auth);
  const req = new NextRequest('http://localhost/api/user/avatar', {
    method: 'POST',
    headers,
    body: body as unknown as BodyInit,
  });
  return POST(req);
}

beforeEach(() => {
  db.written = null;
  vi.resetModules();
});

describe('POST /api/user/avatar', () => {
  it('refuses a request with no bearer token', async () => {
    const res = await post(form(PNG, 'a.png', 'image/png'), null);
    expect(res.status).toBe(401);
    expect(db.written).toBeNull();
  });

  it('writes a PNG and answers with the data url', async () => {
    const res = await post(form(PNG, 'a.png', 'image/png'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; photoURL: string };
    expect(body.ok).toBe(true);
    expect(body.photoURL.startsWith('data:image/png;base64,')).toBe(true);
    expect(db.written).toMatchObject({ photoURL: body.photoURL });
  });

  it('accepts jpeg and webp too', async () => {
    expect((await post(form(JPEG, 'a.jpg', 'image/jpeg'))).status).toBe(200);
    expect((await post(form(WEBP, 'a.webp', 'image/webp'))).status).toBe(200);
  });

  it('refuses a file over the size ceiling before reading it', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(600 * 1024)]);
    const res = await post(form(big, 'big.png', 'image/png'));
    expect(res.status).toBe(413);
    expect(db.written).toBeNull();
  });

  it('refuses a type that is not an image', async () => {
    const res = await post(form(Buffer.from('<html><script>alert(1)</script>'), 'x.png', 'text/html'));
    expect(res.status).toBe(415);
    expect(db.written).toBeNull();
  });

  it('refuses a declared image whose bytes are something else', async () => {
    // The client controls `type`; the first bytes decide what the file is.
    const res = await post(form(Buffer.from('<svg onload="alert(1)"></svg>'), 'x.png', 'image/png'));
    expect(res.status).toBe(415);
    expect(db.written).toBeNull();
  });

  it('refuses an svg even when it is labelled as an image', async () => {
    const res = await post(form(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'x.svg', 'image/svg+xml'));
    expect(res.status).toBe(415);
    expect(db.written).toBeNull();
  });

  it('rate limits one account to five uploads a minute', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await post(form(PNG, `a${i}.png`, 'image/png'))).status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(5);
    expect(statuses.filter((s) => s === 429)).toHaveLength(2);
  });
});

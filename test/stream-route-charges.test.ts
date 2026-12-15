import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * /api/chat/stream is a documented, signed-in model endpoint with no wallet.
 *
 * Measured on production 2026-12-08 (QA account): one POST returned 200 and a
 * real completion ("مرحباً.") while `storedMonthly` stayed 2863 before and
 * after. No charge, no cost line, no per-user limit: any account could use it
 * as a free model proxy and the product paid for every token.
 *
 * Contract: the credit is taken before the model is called, the wallet refusal
 * is the same 402 the chat route uses, and a failure before the first token
 * gives the credit back.
 */
const route = readFileSync(resolve(process.cwd(), 'app/api/chat/stream/route.ts'), 'utf8');

describe('/api/chat/stream charges like the chat route', () => {
  const charge = route.indexOf("consumeCredits(1, 'Stream'");
  const model = route.indexOf('safeStreamText({');

  it('takes a credit before it calls the model', () => {
    expect(charge).toBeGreaterThan(-1);
    expect(model).toBeGreaterThan(-1);
    expect(charge).toBeLessThan(model);
  });

  it('writes the charge down where the runtime log can be read', () => {
    expect(route).toContain("msg: 'stream_charge'");
  });

  it('refuses on the wallet with the same 402 as the chat route', () => {
    // الجسم صار في مكان واحد (src/lib/billing/refusal.ts) وهو الذي يحمل
    // `credits_exhausted`؛ هذا المسار يبنيه به بدل أن يكتبه بيده، فيبقى
    // الرفض واحداً في كل المسارات.
    expect(route).toContain('creditRefusalBody(');
    expect(route).toContain('status: 402');
  });

  it('gives the credit back when the model fails before the first token', () => {
    expect(route).toContain("refundCredits(charge.charged, 'stream_failed', turnId)");
  });

  it('is rate limited per user', () => {
    expect(route).toContain("rateLimitAgent(auth.uid, 'chat_stream'");
  });
});

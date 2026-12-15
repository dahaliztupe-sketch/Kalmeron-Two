import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const webhook = readFileSync('app/api/whatsapp/webhook/route.ts', 'utf8');
const others = [
  'src/lib/billing/fawry/client.ts',
  'src/lib/webhooks/dispatcher.ts',
  'app/api/webhooks/whatsapp/route.ts',
].map((f) => readFileSync(f, 'utf8'));

/**
 * This route is the only surface where an anonymous phone message can spend the
 * project's model budget, so its signature check is the gate that matters. Three
 * things were wrong with it: a header of the wrong length made the comparison
 * throw (500 instead of 403), a preview deployment skipped the check entirely
 * because the gate named `production` only, and the route declared no ceiling
 * while the gateway's window is longer than the platform's.
 */
describe('the WhatsApp webhook signature gate', () => {
  it('guards the length before a constant-time comparison', () => {
    expect(webhook).toContain('if (provided.length !== wanted.length) return false;');
    expect(webhook).toContain('crypto.timingSafeEqual(provided, wanted)');
  });

  it('checks the length in every other signature check in the repo too', () => {
    // The three that already did are why the fourth stood out; this keeps them.
    expect(others[0]).toContain('a.length !== b.length');
    expect(others[1]).toContain('catch');
    expect(others[2]).toContain('Both buffers must be the same length');
  });

  it('requires the token on any Vercel deployment, not production only', () => {
    expect(webhook).toContain('const deployed = Boolean(process.env.VERCEL_ENV)');
    expect(webhook).not.toContain("process.env.VERCEL_ENV === 'production'");
  });

  it('declares a ceiling for a route that calls the model', () => {
    expect(webhook).toContain('export const maxDuration = 60;');
  });
});

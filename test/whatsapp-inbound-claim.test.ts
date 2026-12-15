import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  INBOUND_CLAIM_RETENTION_DAYS,
  WHATSAPP_INBOUND_COLLECTION,
} from '@/src/lib/whatsapp/inbound-claims';

const webhook = readFileSync('app/api/whatsapp/webhook/route.ts', 'utf8');
const cron = readFileSync('app/api/cron/reset-credits/route.ts', 'utf8');
const claims = readFileSync('src/lib/whatsapp/inbound-claims.ts', 'utf8');

/**
 * Twilio retries a webhook it has not heard from within fifteen seconds, and a
 * model call on this route can take longer than that. The per-sender limiter
 * bounds how many calls one number can make; it does not stop the same message
 * being answered twice. This is the claim that does, and the purge that keeps the
 * claim collection from growing forever.
 */
describe('one inbound WhatsApp message is claimed once', () => {
  it('claims by MessageSid, atomically, before any model call', () => {
    expect(claims).toContain("export const WHATSAPP_INBOUND_COLLECTION = 'whatsapp_inbound_claims';");
    expect(claims).toContain('.doc(messageSid).create(');
    const claimAt = webhook.indexOf('await claimInboundMessage(messageSid)');
    const modelAt = webhook.indexOf('meteredText(');
    expect(claimAt).toBeGreaterThan(-1);
    expect(modelAt).toBeGreaterThan(claimAt);
  });

  it('answers a duplicate with an empty TwiML 200, not a second reply', () => {
    expect(webhook).toContain("msg: 'whatsapp_inbound_duplicate'");
    expect(webhook).toContain('<Response></Response>');
  });

  it('stores nothing personal in the claim', () => {
    // The row is the id and the time. A body or a phone number would make it a
    // record that has to be deleted with the account, for no benefit.
    const createCall = claims.slice(claims.indexOf('.doc(messageSid).create('));
    const row = createCall.slice(0, createCall.indexOf('});'));
    expect(row).toContain('createdAt');
    expect(row).not.toContain('phone');
    expect(row).not.toContain('body');
  });

  it('still answers when the claim cannot be written', () => {
    expect(claims).toContain('if (!messageSid) return true;');
    expect(claims).toContain('return true;');
  });

  it('ages the claims out on the daily job, not forever', () => {
    expect(INBOUND_CLAIM_RETENTION_DAYS).toBeLessThanOrEqual(7);
    expect(cron).toContain("await import('@/src/lib/whatsapp/inbound-claims')");
    expect(cron).toContain('await purgeInboundClaims()');
    expect(claims).toContain(".where('createdAt', '<', cutoffMs)");
  });

  it('keeps the collection name in one place', () => {
    expect(webhook).not.toContain("'whatsapp_inbound_claims'");
    expect(cron).not.toContain("'whatsapp_inbound_claims'");
  });
});

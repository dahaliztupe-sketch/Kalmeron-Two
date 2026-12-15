import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { MAX_OTP_ATTEMPTS } from '@/app/api/whatsapp/webhook/route';

const webhook = readFileSync('app/api/whatsapp/webhook/route.ts', 'utf8');

/**
 * A wrong six-digit code used to fall through to normal handling, so the guess
 * was answered by the model, and nothing counted the guesses, so a code could be
 * tried until it expired. This holds the three parts of the fix: a bounded
 * counter on the registration, a terminal answer for a wrong code, and a
 * constant-time comparison.
 */
describe('the WhatsApp OTP path', () => {
  it('bounds the attempts and throws the code away at the cap', () => {
    expect(MAX_OTP_ATTEMPTS).toBeGreaterThanOrEqual(3);
    expect(MAX_OTP_ATTEMPTS).toBeLessThanOrEqual(10);
    expect(webhook).toContain('const spent = next >= MAX_OTP_ATTEMPTS;');
    expect(webhook).toContain("spent\n          ? { otpAttempts: next, otpCode: null, otpExpiresAt: 0 }");
  });

  it('counts the attempt inside a transaction, so parallel guesses cannot slip past', () => {
    expect(webhook).toContain('adminDb.runTransaction(');
    expect(webhook).toContain('otpAttempts');
  });

  it('answers a wrong code instead of falling through to the model', () => {
    expect(webhook).toContain("if (outcome.kind === 'rejected')");
    // The model call must come after the OTP block, not inside its fall-through.
    const otpAt = webhook.indexOf("if (otpMatch) {");
    const modelAt = webhook.indexOf('meteredText(');
    expect(otpAt).toBeGreaterThan(-1);
    expect(modelAt).toBeGreaterThan(otpAt);
  });

  it('still lets a verified sender type six digits as text', () => {
    expect(webhook).toContain("return { kind: 'none' };");
    expect(webhook).toContain("// No unverified registration for this phone");
  });

  it('compares the code in constant time, and guards the length first', () => {
    expect(webhook).toContain('crypto.timingSafeEqual(left, right)');
    expect(webhook).toContain('if (left.length !== right.length) return false;');
  });

  it('clears the counter when a code finally verifies', () => {
    expect(webhook).toContain('otpCode: null, otpAttempts: 0');
  });
});

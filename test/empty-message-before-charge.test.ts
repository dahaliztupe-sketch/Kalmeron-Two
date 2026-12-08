import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * A rejected message must not cost a credit.
 *
 * Measured on production 2026-12-08: a chat request whose content sanitised to
 * nothing (the composer blocks an empty send, a deep link `?q=%20` does not)
 * logged `chat_charge` with monthly 1, moved storedMonthly 2864 -> 2863, opened
 * a turn record, and then returned 400 "Message cannot be empty" with no
 * `credits_refunded` line and no stream at all. The user paid for a request the
 * server refused.
 *
 * Contract: the empty-message guard runs before the wallet is touched, so the
 * refusal leaves no charge and no open turn behind.
 */
const route = readFileSync(resolve(process.cwd(), 'app/api/chat/route.ts'), 'utf8');

describe('empty message never reaches the wallet', () => {
  const guard = route.indexOf("Message cannot be empty");
  const charge = route.indexOf('consumeCredits(');
  const openTurn = route.indexOf('await openTurn(');

  it('has the guard, the charge and the turn record in one file', () => {
    expect(guard).toBeGreaterThan(-1);
    expect(charge).toBeGreaterThan(-1);
    expect(openTurn).toBeGreaterThan(-1);
  });

  it('rejects the empty message before charging a credit', () => {
    expect(guard).toBeLessThan(charge);
  });

  it('rejects the empty message before opening a turn record', () => {
    expect(guard).toBeLessThan(openTurn);
  });
});

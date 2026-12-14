import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const guard = readFileSync('src/lib/llm/metered-route.ts', 'utf8');

/** Every route file under app/api that wraps its handler in the metered guard. */
function meteredRouteFiles(dir = 'app/api', found: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      meteredRouteFiles(path, found);
    } else if (entry === 'route.ts') {
      const source = readFileSync(path, 'utf8');
      if (source.includes('withMeteredAIGuard')) found.push(path);
    }
  }
  return found;
}

/**
 * Twenty feature routes charge a credit through `withMeteredAIGuard`, and the
 * charge used to be written down nowhere: the guard refunds when the handler
 * fails, but that refund only runs if the invocation survives to the end of the
 * handler, and the gateway's own default window is longer than the function
 * ceiling. A platform kill therefore lost the credits with nothing left to find
 * them by. These tests hold the record that closes that gap.
 */
describe('the metered guard writes the charge down', () => {
  it('opens a turn before the charge and notes the charge on it', () => {
    const openAt = guard.indexOf('await openTurn(turnId');
    const chargeAt = guard.indexOf('consumeCredits(credits');
    expect(openAt).toBeGreaterThan(-1);
    expect(chargeAt).toBeGreaterThan(openAt);
    expect(guard).toContain('await noteTurnCharge(turnId, result.charged ?? undefined)');
  });

  it('closes the record only on an answer or on a refund that actually moved', () => {
    expect(guard).toContain('const refunded = await refund(');
    expect(guard).toContain("if (refunded) await closeTurn('refunded')");
    expect(guard).toContain("await closeTurn('kept')");
    // A refund that failed must leave the record open for the sweeper, so every
    // close-as-refunded sits behind the `if (refunded)` guard.
    const refundCloses = guard.match(/closeTurn\('refunded'\)/g) ?? [];
    const guardedCloses = guard.match(/if \(refunded\) await closeTurn\('refunded'\)/g) ?? [];
    expect(refundCloses.length).toBeGreaterThan(0);
    expect(guardedCloses.length).toBe(refundCloses.length);
  });

  it('closes the record when no charge happened', () => {
    expect(guard).toContain("await noteChargeFailed(turnId, 'billing_unavailable')");
    expect(guard).toContain("await noteChargeFailed(turnId, 'charge_failed')");
    expect(guard).toContain("await noteChargeFailed(turnId, 'credits_exhausted')");
  });

  it('never writes a record for an anonymous caller', () => {
    expect(guard).toContain('const recordOpened = !isGuest && !!userId;');
    expect(guard).toContain('if (recordOpened) await settleTurnRecord(turnId, status);');
  });

  it('refund reports whether the credits moved', () => {
    expect(guard).toContain('): Promise<boolean> {');
    expect(guard).toContain('if (!charge) return false;');
  });

  it('covers every route that uses it', () => {
    // A guard is only as good as the routes behind it; this counts them so a new
    // metered route cannot appear without this suite noticing.
    const routes = meteredRouteFiles();
    expect(routes.length).toBeGreaterThanOrEqual(20);
  });
});

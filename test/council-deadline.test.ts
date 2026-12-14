import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  COUNCIL_ATTEMPT_TIMEOUT_MS,
  COUNCIL_CALL_BUDGET_MS,
  COUNCIL_CLIENT_TIMEOUT_MS,
  COUNCIL_ROUTE_MAX_DURATION_MS,
  COUNCIL_ROUTE_MAX_DURATION_S,
} from '@/src/lib/council/deadline';

const route = readFileSync('app/api/council/stream/route.ts', 'utf8');
const page = readFileSync('app/(dashboard)/chat/page.tsx', 'utf8');

/**
 * The council's four ceilings used to disagree: the browser gave up at 30
 * seconds while the server granted one call 25 and the whole council 45. These
 * tests hold the order that makes the server, not the tab, the thing that ends
 * a council - and hold the charge to a record that outlives the request.
 */
describe('council deadlines agree with each other', () => {
  it('orders the four ceilings: attempt < budget < browser < route', () => {
    expect(COUNCIL_ATTEMPT_TIMEOUT_MS).toBeLessThan(COUNCIL_CALL_BUDGET_MS);
    expect(COUNCIL_CALL_BUDGET_MS).toBeLessThan(COUNCIL_CLIENT_TIMEOUT_MS);
    expect(COUNCIL_CLIENT_TIMEOUT_MS).toBeLessThan(COUNCIL_ROUTE_MAX_DURATION_MS);
    expect(COUNCIL_ROUTE_MAX_DURATION_MS).toBe(COUNCIL_ROUTE_MAX_DURATION_S * 1000);
  });

  it('the route declares the function ceiling instead of running on the platform default', () => {
    // Next parses this field statically, so the route must carry the literal and
    // this test is what keeps the literal equal to the shared constant.
    expect(route).toContain(`export const maxDuration = ${COUNCIL_ROUTE_MAX_DURATION_S};`);
    expect(route).not.toContain('export const maxDuration = COUNCIL_ROUTE_MAX_DURATION_S;');
  });

  it('the browser waits on the shared constant, not a literal', () => {
    expect(page).toContain('}, COUNCIL_CLIENT_TIMEOUT_MS);');
    expect(page).not.toContain('}, 30000);');
    expect(page).not.toContain('انتهت مهلة الاستجابة (30 ثانية)');
  });
});

describe('the council charge has a record that outlives the request', () => {
  it('opens the turn before the charge and closes it when the stream ends', () => {
    const openAt = route.indexOf('await openTurn(turnId');
    const chargeAt = route.indexOf('consumeCredits(cost');
    expect(openAt).toBeGreaterThan(-1);
    expect(chargeAt).toBeGreaterThan(openAt);
    expect(route).toContain('await settleTurnRecord(turnId, outcome)');
  });

  it('notes the charge on the record, and closes it when no charge happened', () => {
    expect(route).toContain('await noteTurnCharge(turnId, charged ?? undefined)');
    expect(route).toContain("await noteChargeFailed(turnId, 'billing_unavailable')");
    expect(route).toContain("await noteChargeFailed(turnId, 'credits_exhausted')");
  });

  it('notes the first delivered answer, so the stop rule reads a real number', () => {
    expect(route).toContain('void noteDeliveredChars(turnId, markdown.trim().length)');
  });

  it('settles a stream the reader left before the first byte', () => {
    expect(route).toContain("await settleOnEnd('client_abort');");
  });
});

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * The chat request has two ceilings and they must not drift apart.
 *
 * The bug this pins: the route charged 5 credits before the model ran and the
 * client aborted a flat 30s after sending. A slow answer was killed client-side
 * with the charge kept, and a 200 that arrived in under a second (the route
 * opens the SSE stream and sends `phase` immediately, so headers are always
 * fast) still ended in the client's timeout because the stream itself stalled.
 *
 * Contract: the server's own deadline stays under the platform's maxDuration so
 * it can send an error and close cleanly, and the client waits longer than the
 * server so the server's message is what the user sees.
 */
const route = readFileSync(resolve(process.cwd(), 'app/api/chat/route.ts'), 'utf8');
const page = readFileSync(resolve(process.cwd(), 'app/(dashboard)/chat/page.tsx'), 'utf8');

function int(pattern: RegExp, text: string): number {
  const m = pattern.exec(text);
  if (!m) throw new Error(`pattern not found: ${pattern}`);
  return Number(m[1].replace(/_/g, ''));
}

describe('chat timeouts', () => {
  const serverDeadline = int(/const SERVER_DEADLINE_MS = ([\d_]+)/, route);
  const maxDuration = int(/export const maxDuration = (\d+)/, route);
  const clientIdle = int(/const CHAT_IDLE_TIMEOUT_MS = ([\d_]+)/, page);

  it('gives the server room to send its own error before the platform cuts it', () => {
    expect(serverDeadline).toBeGreaterThan(30_000);
    expect(serverDeadline).toBeLessThan(maxDuration * 1000);
  });

  it('has the client wait longer than the server deadline', () => {
    expect(clientIdle).toBeGreaterThan(serverDeadline);
  });

  it('no longer aborts on a flat 30s stopwatch', () => {
    // The old code pushed a 30000ms timer that called controller.abort().
    expect(page).not.toMatch(/\},\s*30000\),/);
  });

  it('re-arms the client timer on every server event instead of once per send', () => {
    expect(page).toMatch(/const armIdleTimer = \(\) => \{/);
    // One call when headers arrive, one inside the SSE event handler.
    expect(page.match(/armIdleTimer\(\);/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it('refunds the charge on every ending that is not a completed answer', () => {
    // deadline and model error settle in the route; a client abort settles in
    // the shared handler, because two signals can mean "the visitor stopped".
    for (const reason of ["'deadline'", "'stream_error'"]) {
      expect(route).toContain(`settleRefund(${reason})`);
    }
    expect(readFileSync('src/lib/chat/abort-settlement.ts', 'utf8')).toContain("settleRefund('client_abort')");
    // ...and a finished answer keeps it.
    expect(route).toMatch(/send\('done'[\s\S]{0,120}settleKeep\(\)/);
  });
});

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { COUNCIL_ROUTE_MAX_DURATION_S } from '@/src/lib/council/deadline';

const route = readFileSync('app/api/delegate/stream/route.ts', 'utf8');
const hook = readFileSync('src/hooks/useDelegationStream.ts', 'utf8');

/**
 * This route promised a five-minute stream and declared no `maxDuration`, so the
 * platform killed the invocation long before its own timer: `stream_timeout`
 * never arrived and the five-minute promise in the message was false. These
 * tests hold the two halves that make the promise true - a window inside the
 * function ceiling, and a client that reconnects instead of calling the end of a
 * window an error.
 */
describe('the delegation stream window fits inside the function ceiling', () => {
  it('declares maxDuration as a literal Next can read at build time', () => {
    expect(route).toContain(`export const maxDuration = ${COUNCIL_ROUTE_MAX_DURATION_S};`);
  });

  it('ends its own window before the platform can kill it', () => {
    const windowMs = Number(/const MAX_STREAM_MS = ([\d_]+);/.exec(route)?.[1]?.replace(/_/g, '') ?? '0');
    expect(windowMs).toBeGreaterThan(0);
    expect(windowMs).toBeLessThan(COUNCIL_ROUTE_MAX_DURATION_S * 1000);
  });

  it('keeps the heartbeat inside the window', () => {
    const heartbeatMs = Number(/const HEARTBEAT_MS = ([\d_]+);/.exec(route)?.[1]?.replace(/_/g, '') ?? '0');
    expect(heartbeatMs).toBeGreaterThan(0);
    expect(heartbeatMs).toBeLessThan(55_000);
  });

  it('says how long the window was, instead of promising five minutes', () => {
    expect(route).toContain('Math.round(MAX_STREAM_MS / 1000)');
    expect(route).not.toContain('5 دقائق');
  });
});

describe('the client treats the end of a window as a reconnect, not a failure', () => {
  it('reconnects on stream_timeout and only gives up after a bounded number', () => {
    expect(hook).toContain('MAX_STREAM_WINDOWS');
    expect(hook).toContain('windowsRef.current += 1');
    expect(hook).toContain('if (windowsRef.current >= MAX_STREAM_WINDOWS)');
    expect(hook).toContain('connectRef.current?.();');
    expect(hook).toContain('connectRef.current = connect;');
  });

  it('resets the window count when the delegation reaches a terminal event', () => {
    expect(hook).toContain('windowsRef.current = 0;');
  });
});

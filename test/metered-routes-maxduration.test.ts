import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { COUNCIL_ROUTE_MAX_DURATION_S } from '@/src/lib/council/deadline';

/** Every route file under app/api that wraps its handler in the metered guard. */
function meteredRouteFiles(dir = 'app/api', found: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      meteredRouteFiles(path, found);
    } else if (entry === 'route.ts') {
      if (readFileSync(path, 'utf8').includes('withMeteredAIGuard')) found.push(path);
    }
  }
  return found;
}

/**
 * Every metered feature route reaches a provider through the gateway, whose
 * default window is 60 seconds per attempt with one retry - longer than the
 * function ceiling on the plan this project deploys to. None of these routes
 * declared `maxDuration`, so the platform killed the invocation in the middle of
 * a call that was still working: no answer, no refund, and (before the guard's
 * own record) no trace of the charge.
 *
 * Declaring the ceiling does not make a slow call fit; it makes the platform's
 * limit the one the code knows about, and the record the guard now writes is
 * what the sweeper closes. Both halves are needed, which is why this test
 * discovers the routes instead of trusting a hand-kept list.
 */
describe('every metered route declares the function ceiling', () => {
  const routes = meteredRouteFiles();

  it('finds the metered routes at all', () => {
    expect(routes.length).toBeGreaterThanOrEqual(20);
  });

  it('declares maxDuration as a literal in every one of them', () => {
    const missing = routes.filter(
      (file) => !/export const maxDuration = \d+;/.test(readFileSync(file, 'utf8')),
    );
    expect(missing).toEqual([]);
  });

  it('declares a ceiling no larger than the plan allows, and never smaller than the council budget', () => {
    for (const file of routes) {
      const source = readFileSync(file, 'utf8');
      const value = Number(/export const maxDuration = (\d+);/.exec(source)?.[1] ?? '0');
      expect(value, file).toBe(COUNCIL_ROUTE_MAX_DURATION_S);
    }
  });
});

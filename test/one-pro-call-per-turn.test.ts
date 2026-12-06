import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

/**
 * One PRO request per turn, product-wide. The council call is the PRO call the
 * user's answer comes from; the specialist draft calls that feed it must stay on
 * the flash-lite bucket, otherwise a single specialist turn spends two of the
 * twenty daily PRO requests.
 *
 * This reads the graph's own import list, so a new node cannot quietly add a
 * second PRO call.
 */
describe('one PRO call per turn', () => {
  const supervisor = readFileSync(join(ROOT, 'src/ai/orchestrator/supervisor.ts'), 'utf8');
  const imported = Array.from(
    new Set(
      Array.from(supervisor.matchAll(/from '@\/((?:src\/ai\/agents|agents)\/[a-z-]+\/agent)'/g)).map(
        (m) => m[1] + '.ts',
      ),
    ),
  );

  it('finds the chat-reachable agent modules', () => {
    expect(imported.length).toBeGreaterThanOrEqual(15);
  });

  it('no chat-reachable agent module calls the PRO model', () => {
    const offenders = imported.filter((rel) => {
      try {
        return readFileSync(join(ROOT, rel), 'utf8').includes('MODELS.PRO');
      } catch {
        return false;
      }
    });
    expect(offenders).toEqual([]);
  });

  it('the council still uses the PRO model for the answer', () => {
    const council = readFileSync(join(ROOT, 'src/ai/panel/council.ts'), 'utf8');
    expect(council).toContain('MODELS.PRO');
  });
});

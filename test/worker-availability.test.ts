/**
 * إشارة صحّة العمال: ما يُقاس يصبح سطراً قابلاً للعدّ.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { summariseWorkers, WORKER_KEYS } from '@/src/lib/workers/availability-log';

const T0 = 1_800_000_000_000;
const DAY = 86_400_000;

describe('summariseWorkers', () => {
  it('reports a not_deployed worker with how long it has been down', () => {
    const first = summariseWorkers({ pdfWorker: 'not_deployed' }, null, T0);
    expect(first.down).toEqual([{ name: 'pdfWorker', state: 'not_deployed', daysDown: 0 }]);

    const later = summariseWorkers({ pdfWorker: 'not_deployed' }, first.next, T0 + 3 * DAY);
    expect(later.down[0].daysDown).toBe(3);
    expect(later.next.pdfWorker.firstSeenMs).toBe(T0);
  });

  it('restarts the clock when the state changes', () => {
    const first = summariseWorkers({ pdfWorker: 'not_deployed' }, null, T0);
    const changed = summariseWorkers({ pdfWorker: 'unreachable' }, first.next, T0 + 2 * DAY);
    expect(changed.next.pdfWorker).toEqual({ state: 'unreachable', firstSeenMs: T0 + 2 * DAY });
    expect(changed.down[0].daysDown).toBe(0);
  });

  it('reports nothing down when every worker answers', () => {
    const summary = summariseWorkers(
      { pdfWorker: 'up', egyptCalc: 'up', llmJudge: 'up', embeddingsWorker: 'up' },
      null,
      T0,
    );
    expect(summary.down).toEqual([]);
  });

  it('ignores keys it does not know and values that are missing', () => {
    const summary = summariseWorkers({ firestore: 'down', pdfWorker: undefined } as never, null, T0);
    expect(summary.down).toEqual([]);
    expect(Object.keys(summary.next)).toEqual([]);
  });

  it('covers exactly the four worker keys the health check measures', () => {
    expect([...WORKER_KEYS]).toEqual(['pdfWorker', 'egyptCalc', 'llmJudge', 'embeddingsWorker']);
  });
});

describe('wiring', () => {
  it('the health probe logs the worker signal and persists it', () => {
    const route = readFileSync('app/api/cron/health-probe/route.ts', 'utf8');
    expect(route).toContain('summariseWorkers');
    expect(route).toContain('logWorkerAvailability');
  });
});

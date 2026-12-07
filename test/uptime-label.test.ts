import { describe, it, expect } from 'vitest';
import { uptimeLabel } from '@/src/lib/status/uptime-label';

describe('uptimeLabel', () => {
  it('names the sample count instead of implying continuous monitoring', () => {
    const label = uptimeLabel({ uptimePct: 100, windowMinutes: 2880, samples: 3, okSamples: 3 });
    expect(label).toContain('نجحت 3 من 3 قياسات');
    expect(label).toContain('2880');
    expect(label).toContain('لا مراقبة مستمرة');
  });

  it('derives the ok count when only the percentage was stored', () => {
    const label = uptimeLabel({ uptimePct: 66.666, windowMinutes: 1440, samples: 3 });
    expect(label).toContain('نجحت 2 من 3 قياسات');
  });

  it('does not claim a window when the summary predates the counters', () => {
    const label = uptimeLabel({ uptimePct: 100, windowMinutes: 2880 });
    expect(label).toBe('نسبة نجاح القياسات المسجّلة: 100.00%');
    expect(label).not.toContain('خلال آخر');
  });

  it('says nothing when there is no percentage', () => {
    expect(uptimeLabel({ uptimePct: null, windowMinutes: 0, samples: 1 })).toBeNull();
    expect(uptimeLabel({})).toBeNull();
  });
});

import { describe, it, expect, beforeEach } from 'vitest';
import { registerTraceOwner, getTraceOwner, resetTraceOwners } from '@/src/lib/delegation/trace-owner';

/**
 * معرّف التتبّع كان تصريحاً: من يملك `traceId` يفتح البثّ ويقرأ أحداث التفويض.
 * الخريطة تربطه بصاحبه، والمسار يقارن.
 */
describe('trace owners', () => {
  beforeEach(() => resetTraceOwners());

  it('answers the owner that registered the trace', () => {
    registerTraceOwner('dlg_1_abc', 'user-1');
    expect(getTraceOwner('dlg_1_abc')).toBe('user-1');
  });

  it('answers null for a trace it never saw', () => {
    expect(getTraceOwner('dlg_2_zzz')).toBeNull();
  });

  it('forgets a trace after its window', () => {
    registerTraceOwner('dlg_3_abc', 'user-1', 1_000);
    expect(getTraceOwner('dlg_3_abc', 1_000 + 29 * 60 * 1000)).toBe('user-1');
    expect(getTraceOwner('dlg_3_abc', 1_000 + 31 * 60 * 1000)).toBeNull();
  });

  it('ignores an empty trace id or user', () => {
    registerTraceOwner('', 'user-1');
    registerTraceOwner('dlg_4_abc', '');
    expect(getTraceOwner('dlg_4_abc')).toBeNull();
  });
});

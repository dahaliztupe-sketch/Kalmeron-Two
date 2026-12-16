import { describe, it, expect } from 'vitest';
import { queryInt } from '@/src/lib/http/query-number';

/**
 * `Math.min(Number(v), 50)` لا تحمي من NaN: `Math.min(NaN, 50)` هو NaN،
 * والرقم يصل إلى Firestore في `.limit(NaN)` فيرمي. وكان السقف الأدنى غائباً،
 * فـ`-5` يمرّ كما هو.
 */
describe('queryInt', () => {
  const opts = { min: 1, max: 50, fallback: 20 };

  it('answers the default when the parameter is absent or empty', () => {
    expect(queryInt(null, opts)).toBe(20);
    expect(queryInt(undefined, opts)).toBe(20);
    expect(queryInt('', opts)).toBe(20);
    expect(queryInt('   ', opts)).toBe(20);
  });

  it('answers the default when the parameter is not a number', () => {
    expect(queryInt('abc', opts)).toBe(20);
    expect(queryInt('12abc', opts)).toBe(20);
    expect(queryInt('Infinity', opts)).toBe(20);
    expect(queryInt('NaN', opts)).toBe(20);
  });

  it('clamps both ends', () => {
    expect(queryInt('999999', opts)).toBe(50);
    expect(queryInt('-5', opts)).toBe(1);
    expect(queryInt('0', opts)).toBe(1);
  });

  it('keeps a value inside the range', () => {
    expect(queryInt('5', opts)).toBe(5);
    expect(queryInt('50', opts)).toBe(50);
    expect(queryInt('1', opts)).toBe(1);
  });

  it('truncates a fraction rather than passing it on', () => {
    expect(queryInt('7.9', opts)).toBe(7);
  });
});

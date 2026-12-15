import { describe, it, expect } from 'vitest';
import { isSafeNextPath } from '@/src/lib/auth/next-path';

/**
 * `next` لا يخرج من الموقع.
 *
 * الفحص النصي كان يرفض `//evil.com` ويقبل `/\\evil.com`، والمتصفح يعامل `\\`
 * كـ`/` فيصير `//evil.com`. وTab وNewline يُحذفان من العنوان قبل التحليل، فـ
 * `/\\t/evil.com` يعطي نفس النتيجة. الفحص الآن يحلّل المسار بقواعد URL.
 */
describe('isSafeNextPath', () => {
  it('accepts an ordinary internal path', () => {
    expect(isSafeNextPath('/dashboard/usage')).toBe(true);
  });

  it('rejects protocol-relative URLs', () => {
    expect(isSafeNextPath('//evil.com')).toBe(false);
  });

  it('rejects a backslash that the browser turns into //', () => {
    expect(isSafeNextPath('/\\evil.com')).toBe(false);
  });

  it('rejects a path with a tab or newline that the browser strips', () => {
    expect(isSafeNextPath('/\t/evil.com')).toBe(false);
    expect(isSafeNextPath('/\n/evil.com')).toBe(false);
  });

  it('rejects an absolute URL', () => {
    expect(isSafeNextPath('https://evil.com')).toBe(false);
  });

  it('keeps rejecting auth pages', () => {
    expect(isSafeNextPath('/auth/login')).toBe(false);
    expect(isSafeNextPath('/auth')).toBe(false);
  });
});

/**
 * عنوان التبويب: مسار واحد، عنوان واحد.
 *
 * تفشل على الكود القديم: كل صفحة في (dashboard) تحمل عنوان «لوحة التحكم»، لأن
 * الـ layout يضبط metadata مرة واحدة والصفحات مكوّنات عميل.
 */
import { describe, it, expect } from 'vitest';
import { APP_TITLE_SUFFIX, documentTitleFor, titleForPath } from '@/src/lib/nav/route-title';
import { FLAT_NAV } from '@/src/lib/navigation';

describe('titleForPath', () => {
  it('names the page, not the section', () => {
    expect(titleForPath('/chat', FLAT_NAV)).toBe('المساعد الذكي');
    expect(titleForPath('/financial-model', FLAT_NAV)).toBe('النموذج المالي');
    expect(titleForPath('/workflows-runner', FLAT_NAV)).toBe('مشغّل الأتمتة');
  });

  it('prefers the longest match so a sub-page does not borrow its parent title', () => {
    expect(titleForPath('/settings/usage', FLAT_NAV)).toBe('الاستخدام');
    expect(titleForPath('/settings', FLAT_NAV)).toBe('الإعدادات');
    expect(titleForPath('/settings/privacy', FLAT_NAV)).toBe('الإعدادات');
  });

  it('ignores query strings and hashes', () => {
    expect(titleForPath('/chat?thread=1', FLAT_NAV)).toBe('المساعد الذكي');
    expect(titleForPath('/dashboard#top', FLAT_NAV)).toBe('لوحة القيادة');
  });

  it('returns null for a path the navigation does not know', () => {
    expect(titleForPath('/definitely-not-a-route', FLAT_NAV)).toBeNull();
  });
});

describe('documentTitleFor', () => {
  it('appends the product name once', () => {
    expect(documentTitleFor('/chat', FLAT_NAV)).toBe(`المساعد الذكي | ${APP_TITLE_SUFFIX}`);
  });

  it('falls back to the product name alone', () => {
    expect(documentTitleFor('/definitely-not-a-route', FLAT_NAV)).toBe(APP_TITLE_SUFFIX);
  });
});

describe('the navigation is a complete title source', () => {
  it('every nav destination has a non-empty label', () => {
    for (const item of FLAT_NAV) {
      expect(item.label.trim().length).toBeGreaterThan(0);
    }
  });

  it('no two destinations share a label, so tabs are distinguishable', () => {
    const seen = new Map<string, string>();
    for (const item of FLAT_NAV) {
      const previous = seen.get(item.label);
      expect(previous, `duplicate label "${item.label}" for ${item.href} and ${previous}`).toBeUndefined();
      seen.set(item.label, item.href);
    }
  });

  it('two different routes do not produce the same tab title', () => {
    const titles = FLAT_NAV.map((i) => documentTitleFor(i.href, FLAT_NAV));
    expect(new Set(titles).size).toBe(titles.length);
  });
});

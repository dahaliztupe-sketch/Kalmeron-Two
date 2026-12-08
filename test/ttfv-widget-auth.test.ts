import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

/**
 * لوحة TTFV كانت تطلب مساراً محمياً بلا ترويسة مصادقة، فتعود 401 دائماً وتظهر
 * «تعذّر التحميل: HTTP 401» على /admin لكل مشرف (شوهد على الإنتاج 2026-12-08).
 * هذا الاختبار يمنع عودة الطلب المجهول.
 */
const SOURCE = fs.readFileSync('components/admin/TtfvWidget.tsx', 'utf8');

describe('TtfvWidget', () => {
  it('sends the signed-in user token with its admin request', () => {
    expect(SOURCE).toContain('getIdToken');
    expect(SOURCE).toMatch(/Authorization: `Bearer \$\{token\}`/);
  });

  it('waits for a user instead of firing an anonymous request', () => {
    expect(SOURCE).toMatch(/if \(!user\) return;/);
    expect(SOURCE).toMatch(/\}, \[user\]\);/);
  });
});

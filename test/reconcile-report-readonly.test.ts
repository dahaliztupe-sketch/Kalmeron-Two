import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * صفحة التقرير تقرأ ولا تكتب.
 *
 * مهمة المطابقة الليلية تستطيع قصّ كل محفظة تلمسها، ولذلك لا يجوز أن تمرّ صفحة
 * تقرير من خلالها: نسيان `dryRun: true` مرة واحدة يعني أرصدة كل المستخدمين.
 * الحماية هنا بنيوية — الدالة التوأم لا تحتوي batch ولا commit ولا سجلّاً — وهذا
 * الاختبار يثبّت ذلك، لأنه أسهل من أن يُلاحَظ في المراجعة لاحقاً.
 */
describe('the reconcile report cannot move a balance', () => {
  const lib = readFileSync('src/lib/billing/reconcile-wallets.ts', 'utf8');
  const route = readFileSync('app/api/admin/reconcile-report/route.ts', 'utf8');
  const client = readFileSync('app/admin/reconcile/_page-client.tsx', 'utf8');

  function fnBody(name: string): string {
    const start = lib.indexOf(`export async function ${name}(`);
    expect(start).toBeGreaterThan(-1);
    const next = lib.indexOf('\nexport ', start + 1);
    return next === -1 ? lib.slice(start) : lib.slice(start, next);
  }

  it('summarizeStaleWallets has no write path and logs nothing', () => {
    const fn = fnBody('summarizeStaleWallets');
    expect(fn).not.toMatch(/\.batch\(/);
    expect(fn).not.toMatch(/\.commit\(/);
    expect(fn).not.toMatch(/batch\.set\(/);
    expect(fn).not.toContain('logger');
  });

  it('the route reads through the read-only twin, never the writer', () => {
    expect(route).toContain('summarizeStaleWallets');
    expect(route).not.toContain('reconcileStaleWallets');
    expect(route).toContain('requirePlatformAdmin');
  });

  it('the page asks that route for its numbers, with the caller token', () => {
    expect(client).toContain('/api/admin/reconcile-report');
    expect(client).toContain('Authorization: `Bearer ${token}`');
  });
});

/**
 * حدّ المصادقة: اسم الحارس يقول ما يفعله.
 *
 * كان require-admin يصدّر requireAuth / withAuth / getAuthenticatedUser
 * كمرادفات لحارس مدير المنصة، فصار مسار محادثة للمستخدم محمياً بحارس إدارة:
 * كل مستخدم مسجّل يُرفض بـ403. الاختبارات هنا تمنع عودة الاسم العام.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) {
      if (entry === 'node_modules' || entry.startsWith('.')) continue;
      walk(p, out);
    } else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
      out.push(p);
    }
  }
  return out;
}

describe('حدّ المصادقة', () => {
  it('require-admin لا يصدّر أسماء عامة تعني "مستخدم مسجّل"', () => {
    const src = readFileSync('src/lib/security/require-admin.ts', 'utf8');
    expect(src).toContain('export async function requirePlatformAdmin');
    expect(src).not.toMatch(/export const requireAuth\b/);
    expect(src).not.toMatch(/export const withAuth\b/);
    expect(src).not.toMatch(/export const getAuthenticatedUser\b/);
  });

  it('لا ملف يستورد تلك المرادفات من require-admin', () => {
    const files = [...walk('app'), ...walk('src')];
    const offenders = files.filter((f) => {
      const s = readFileSync(f, 'utf8');
      if (!s.includes("security/require-admin")) return false;
      return /\{[^}]*\b(requireAuth|withAuth|getAuthenticatedUser)\b[^}]*\}\s*from\s*'@\/src\/lib\/security\/require-admin'/.test(s);
    });
    expect(offenders).toEqual([]);
  });

  it('مسار محادثة المستخدم لا يستعمل حارس الإدارة', () => {
    const src = readFileSync('app/api/chat/stream/route.ts', 'utf8');
    expect(src).not.toContain('security/require-admin');
    expect(src).toContain('verifyIdToken');
  });
});

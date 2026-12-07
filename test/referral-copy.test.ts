import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * برنامج الإحالات يكتب users/{uid}.credits_bonus ولا شيء يقرأ هذا الحقل:
 * الرصيد الذي يفرضه التطبيق في user_credits. فالصفحة كانت تعد بـ«+500 رصيد
 * فوري» و«+5,000 رصيد» ولا يصل منه شيء إلى محفظة أحد.
 */
function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.git' || entry === '.next') continue;
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

function readersOfCreditsBonus(): string[] {
  const files = [...walk('src'), ...walk('app'), ...walk('components'), ...walk('contexts')];
  return files.filter((f) => {
    if (f.endsWith(path.join('referrals', 'manager.ts'))) return false;
    return readFileSync(f, 'utf8').includes('credits_bonus');
  });
}

describe('referral copy', () => {
  const page = readFileSync('app/(dashboard)/settings/referrals/page.tsx', 'utf8');

  it('does not promise credits while nothing consumes the bonus field', () => {
    if (readersOfCreditsBonus().length > 0) return;
    expect(page).not.toContain('+500 رصيد');
    expect(page).not.toContain('+5,000 رصيد');
  });

  it('says the reward is not connected to the wallet yet', () => {
    expect(page).toContain('غير موصولة بالمحفظة');
  });
});

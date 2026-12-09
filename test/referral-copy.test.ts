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

/**
 * 2026-12-09: #544 fixed the page and left the rest of the path claiming payouts
 * that never happened - the API answered "you got 500 extra credits", the record
 * marked the referee rewarded, and the stats panel reported 5,000 credits earned
 * per conversion. None of it reached a wallet, because nothing reads
 * `credits_bonus`. These tests keep the whole path saying what is true.
 */
/** Code without comments: the field name may still be named in an explanation. */
function codeOnly(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\/\/.*$/gm, '');
}

describe('the referral path does not claim a payout', () => {
  const manager = readFileSync('src/lib/referrals/manager.ts', 'utf8');
  const route = readFileSync('app/api/referrals/route.ts', 'utf8');

  it('writes no bonus field anywhere', () => {
    expect(codeOnly(manager)).not.toContain('credits_bonus');
  });

  it('marks neither side as rewarded', () => {
    expect(manager).not.toMatch(/rewardedReferrer:\s*true/);
    expect(manager).not.toMatch(/rewardedReferee:\s*true/);
  });

  it('reports zero rewards earned, not a product of conversions', () => {
    expect(manager).toContain('totalRewardsEarned: 0');
    expect(manager).not.toMatch(/totalRewardsEarned:\s*totalConversions\s*\*/);
  });

  it('the API answer does not claim credits were added', () => {
    expect(route).not.toContain('حصلت على');
    expect(route).not.toContain('500 رصيد');
    expect(route).toContain('لا يُضاف رصيد الآن');
    expect(route).toContain('rewarded: false');
  });
});

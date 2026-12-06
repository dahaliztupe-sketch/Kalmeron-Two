import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Shape checks for firestore.rules that need no emulator.
 *
 * The behavioural suite (test/firestore-rules.test.ts) skips itself unless
 * `@firebase/rules-unit-testing` is installed and the Firestore emulator is
 * running, and it is not a dependency here — so in practice the published
 * rules have had no automated coverage at all. A rules edit that opened a
 * collection or dropped the deny-all fallback would ship unnoticed.
 *
 * These assertions are deliberately about structure: which paths exist, and
 * whether each one is owner-only or deny-all. They cannot prove a rule
 * evaluates correctly, but they do catch the regression that matters most,
 * a collection silently losing its guard.
 */
const RULES = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');

/** The `{ ... }` block that follows `match /<path>`, brace-matched. */
function block(path: string): string {
  const marker = `match /${path}`;
  const start = RULES.indexOf(marker);
  if (start === -1) throw new Error(`no match block for ${path}`);
  // The block brace comes after the whole path, which itself may contain
  // `{param}` segments — so start looking past the matched path text.
  const open = RULES.indexOf('{', start + marker.length);
  let depth = 0;
  for (let i = open; i < RULES.length; i++) {
    if (RULES[i] === '{') depth++;
    else if (RULES[i] === '}') {
      depth--;
      if (depth === 0) return RULES.slice(open, i + 1);
    }
  }
  throw new Error(`unbalanced block for ${path}`);
}

function denyAll(path: string): boolean {
  return /allow read, write: if false/.test(block(path));
}

describe('firestore rules shape', () => {
  it('keeps the deny-all fallback for anything not listed', () => {
    expect(denyAll('{document=**}')).toBe(true);
  });

  it.each([
    '_ai_cache/{entry}',
    'deletion_requests/{docId}',
    '_health/{doc}',
    'analytics_events/{doc}',
    'cost_events/{doc}',
  ])('keeps %s closed to clients', (path) => {
    expect(denyAll(path)).toBe(true);
  });

  it('keeps the client-only guard on user subcollections', () => {
    // Every one of these is written by the app under users/{uid}/...
    const owned = [
      'ideas/{docId}',
      'chat_history/{docId}',
      'saved_prompts/{docId}',
      'memories/{docId}',
      'businessPlans/{docId}',
      'personas/{docId}',
      'saved_companies/{docId}',
      'settings/{settingId}',
      'preferences/{docId}',
    ];
    for (const path of owned) {
      const body = block(path);
      expect(body, `${path} must stay owner-only`).toMatch(/if isOwner\(userId\)/);
      expect(body, `${path} must not open writes`).not.toMatch(/if true/);
    }
  });

  it('requires the writer to own the feedback record', () => {
    // The chat thumbs-up path writes /feedbacks/{uid}_{messageId} with
    // userId: user.uid, so the write rule must check incoming().userId.
    expect(block('feedbacks/{docId}')).toMatch(/isIncomingOwner\(\)/);
  });

  it('lets the owner edit only profile fields on their own user document', () => {
    // firestore.rules used to allow `allow update: if isOwner(userId)` on
    // /users/{userId}, so any signed-in user could set users.plan from the
    // browser. app/api/user/credits/route.ts reads users.plan to pick which
    // plan's limits to report, so that was a free upgrade.
    const users = block('users/{userId}');
    expect(users).toMatch(/allow update: if isOwner\(userId\) && onlyProfileFields\(\)/);
    expect(users, 'owner update must not be unguarded').not.toMatch(
      /allow update: if isOwner\(userId\);/
    );

    const fn = /function onlyProfileFields\(\)[\s\S]*?hasOnly\(\[([\s\S]*?)\]\)/.exec(RULES);
    expect(fn, 'onlyProfileFields() allowlist not found').not.toBeNull();
    const allowed = new Set((fn?.[1] ?? '').match(/'[^']+'/g)?.map((q) => q.slice(1, -1)));

    // Server-owned: never client-writable.
    for (const field of ['plan', 'credits', 'credit_balance', 'subscription', 'trial_ends_at']) {
      expect(allowed.has(field), `${field} must not be client-writable`).toBe(false);
    }
    // Fields the client writes today, from the code paths named above.
    for (const field of [
      'name', 'email', 'profile_completed', 'company_name', 'goals',
      'tour_completed', 'displayName', 'role', 'phone', 'bio', 'stage', 'updatedAt',
    ]) {
      expect(allowed.has(field), `${field} must stay client-writable`).toBe(true);
    }
  });

  it('never grants a client write unconditionally', () => {
    const unconditionalWrites = RULES.split('\n')
      .map((line, i) => ({ line, n: i + 1 }))
      .filter(({ line }) => /allow[^;]*write[^;]*if true/.test(line));
    expect(unconditionalWrites).toEqual([]);
  });

  it('only exposes the public read-only collections anonymously', () => {
    const publicReads = RULES.split('\n')
      .map((line, i) => ({ line, n: i + 1 }))
      .filter(({ line }) => /allow[^;]*read[^;]*if true/.test(line))
      .map(({ line }) => line.trim().split(/\s+/)[0]);
    // opportunities and success_stories are marketing content, read-only.
    expect(publicReads.length).toBeGreaterThan(0);
    for (const path of ['opportunities', 'success_stories']) {
      expect(block(`${path}/{doc}`)).toMatch(/allow read: if true; allow write: if false/);
    }
  });
});

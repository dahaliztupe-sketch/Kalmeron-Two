import { describe, it, expect } from 'vitest';
import { promises as fs } from 'node:fs';

/**
 * router-001 from the golden dataset: "عايز أعمل دراسة جدوى لمطعم كشري"
 * must route to PLAN_BUILDER, not IDEA_VALIDATOR. The dataset is the spec;
 * this pins both the LLM classifier prompt and the heuristic fallback so the
 * two cannot drift apart again.
 */
describe('feasibility-study routing', () => {
  it('classifier prompt assigns دراسة جدوى to PLAN_BUILDER, not IDEA_VALIDATOR', async () => {
    const src = await fs.readFile('src/ai/orchestrator/supervisor.ts', 'utf-8');
    const ideaLine = src.split('\n').find((l) => l.includes('- IDEA_VALIDATOR:'));
    const planLine = src.split('\n').find((l) => l.includes('- PLAN_BUILDER:'));
    expect(ideaLine).toBeDefined();
    expect(planLine).toBeDefined();
    expect(ideaLine).not.toContain('جدوى');
    expect(planLine).toContain('جدوى');
  });

  it('heuristic fallback routes دراسة جدوى to PLAN_BUILDER', async () => {
    const src = await fs.readFile('src/ai/orchestrator/supervisor.ts', 'utf-8');
    const planRe = /if \(\/\(([^)]*)\)\/i\.test\(m\)\) return 'PLAN_BUILDER';/.exec(src);
    const ideaRe = /if \(\/\(([^)]*)\)\/i\.test\(m\)\) return 'IDEA_VALIDATOR';/.exec(src);
    expect(planRe).toBeTruthy();
    expect(ideaRe).toBeTruthy();
    expect(planRe![1]).toContain('جدوى');
    expect(ideaRe![1]).not.toContain('جدوى');
    // and the heuristic itself matches the golden input
    const re = new RegExp(`(${planRe![1]})`, 'i');
    expect(re.test('عايز أعمل دراسة جدوى لمطعم كشري في المعادي.')).toBe(true);
  });
});

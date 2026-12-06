import { describe, it, expect } from 'vitest';
import { INTENT_CATALOG, heuristicIntent } from '@/src/ai/orchestrator/intent-router';

/**
 * router-001 from the golden dataset: "عايز أعمل دراسة جدوى لمطعم كشري"
 * must route to PLAN_BUILDER, not IDEA_VALIDATOR. The dataset is the spec;
 * this pins both the classifier catalog (which the prompt is generated from)
 * and the heuristic fallback so the two cannot drift apart again.
 */
describe('feasibility-study routing', () => {
  it('classifier catalog assigns دراسة جدوى to PLAN_BUILDER, not IDEA_VALIDATOR', () => {
    const plan = INTENT_CATALOG.find((spec) => spec.intent === 'PLAN_BUILDER');
    const idea = INTENT_CATALOG.find((spec) => spec.intent === 'IDEA_VALIDATOR');
    expect(plan).toBeDefined();
    expect(idea).toBeDefined();
    expect(plan!.when).toContain('جدوى');
    expect(idea!.when).not.toContain('جدوى');
  });

  it('heuristic fallback routes دراسة جدوى to PLAN_BUILDER', () => {
    expect(heuristicIntent('عايز أعمل دراسة جدوى لمطعم كشري في المعادي.')).toBe('PLAN_BUILDER');
  });
});

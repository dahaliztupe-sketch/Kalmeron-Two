/**
 * P0-5: the founder path.
 *
 * The plan used to end at a step list with no stage, no exit criterion and no
 * next step. These tests pin the properties that keep the gate honest: every
 * stage has exactly three tasks and a numeric criterion, the criterion is always
 * labelled a target rather than a benchmark, and nothing is reported as met
 * without the founder's own numbers.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  founderStageGates,
  gateFor,
  stageFromIntake,
  companyStageFor,
  stageProgress,
} from '@/src/lib/company/founder-stage-gate';
import { WORKFLOW_LIBRARY } from '@/src/lib/workflows/library';

describe('founder stage gates', () => {
  it('has four stages in order, each with three tasks and a numeric exit', () => {
    const gates = founderStageGates();
    expect(gates.map((g) => g.id)).toEqual(['validate', 'first_customer', 'first_revenue', 'growth']);
    for (const g of gates) {
      expect(g.tasks).toHaveLength(3);
      expect(g.exit.target).toBeGreaterThan(0);
      expect(g.exit.basis).toBe('needs_check');
      expect(g.labelAr.length).toBeGreaterThan(0);
      expect(g.purposeAr.length).toBeGreaterThan(0);
    }
    expect(gates[0].next).toBe('first_customer');
    expect(gates[3].next).toBeNull();
  });

  it('only links workflows that exist in the library', () => {
    const ids = new Set(WORKFLOW_LIBRARY.map((w) => w.id));
    for (const g of founderStageGates()) {
      for (const t of g.tasks) {
        if (t.workflowId) expect(ids.has(t.workflowId)).toBe(true);
      }
    }
  });

  it('maps the intake answer onto the path', () => {
    expect(stageFromIntake('idea')).toBe('validate');
    expect(stageFromIntake('prototype')).toBe('first_customer');
    expect(stageFromIntake('customers')).toBe('first_revenue');
    expect(stageFromIntake(undefined)).toBe('validate');
    expect(stageFromIntake('')).toBe('validate');
  });

  it('maps onto the existing CompanyStage enum', () => {
    expect(companyStageFor('validate')).toBe('idea');
    expect(companyStageFor('first_customer')).toBe('mvp');
    expect(companyStageFor('first_revenue')).toBe('early');
    expect(companyStageFor('growth')).toBe('growth');
  });

  it('claims nothing when the founder has no numbers', () => {
    const p = stageProgress('validate');
    expect(p.met).toBe(false);
    expect(p.unmet[0]).toContain('12');
    expect(p.next?.id).toBe('first_customer');
  });

  it('counts the remaining gap against the target', () => {
    const p = stageProgress('validate', { interviews: 5 });
    expect(p.met).toBe(false);
    expect(p.unmet[0]).toContain('7');
  });

  it('marks the stage met only when the number reaches the target', () => {
    const p = stageProgress('validate', { interviews: 12 });
    expect(p.met).toBe(true);
    expect(p.unmet).toEqual([]);
  });

  it('ignores numbers that belong to another stage', () => {
    // paying customers say nothing about interviews.
    const p = stageProgress('validate', { payingCustomers: 50 });
    expect(p.met).toBe(false);
  });

  it('reads its own file: every task says how long it takes', () => {
    const src = readFileSync(path.join(process.cwd(), 'src/lib/company/founder-stage-gate.ts'), 'utf8');
    expect(src).toContain('needs_check');
    for (const g of founderStageGates()) {
      for (const t of g.tasks) expect(t.days).toBeGreaterThan(0);
    }
    expect(gateFor('growth').next).toBeNull();
  });
});

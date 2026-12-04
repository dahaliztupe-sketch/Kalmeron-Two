/**
 * P0-5 on the page: the stage gate has to be readable, and it has to show the
 * number, not just the word "stage". Rendering the component is the cheapest
 * check that the Arabic card is actually in the markup a founder sees.
 */
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { PlanView, type StageGateView } from '@/components/plan/PlanView';
import { gateFor, stageProgress } from '@/src/lib/company/founder-stage-gate';

const plan = {
  idea: 'x',
  verdict: 'refine',
  verdictReason: 'r',
  swot: { strengths: [], weaknesses: [], opportunities: [], threats: [] },
  targetCustomer: 't',
  competitors: [],
  risks: [],
  toVerify: ['سعر'],
  nextSteps: [{ action: 'a', days: 3, costEgp: null }],
} as never;

function view(): StageGateView {
  const g = gateFor('validate');
  const p = stageProgress('validate');
  return {
    stage: g.id,
    companyStage: 'idea',
    labelAr: g.labelAr,
    purposeAr: g.purposeAr,
    exit: g.exit,
    tasks: g.tasks,
    next: g.next ? { stage: g.next, labelAr: gateFor(g.next).labelAr } : null,
    met: p.met,
    unmet: p.unmet,
  };
}

describe('PlanView stage gate', () => {
  it('renders the stage, the exit number and the three tasks', () => {
    const html = renderToStaticMarkup(createElement(PlanView, { plan, stageGate: view() }));
    expect(html).toContain('مرحلتك الآن');
    expect(html).toContain('التحقق');
    expect(html).toContain('12');
    expect(html).toContain('مقابلة');
    expect((html.match(/<li/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it('labels the criterion as a target that needs checking, not a benchmark', () => {
    const html = renderToStaticMarkup(createElement(PlanView, { plan, stageGate: view() }));
    expect(html).toContain('هدف مقترح، يحتاج تحقق');
  });

  it('renders no stage section when the plan has none', () => {
    const html = renderToStaticMarkup(createElement(PlanView, { plan }));
    expect(html).not.toContain('مرحلتك الآن');
  });
});

/**
 * Skills coverage per agent.
 *
 * `AGENT_SKILL_REGISTRY` decides which SKILL.md files get injected into an
 * agent's system prompt. Nothing failed when an agent was missing from it: the
 * agent simply ran with no expertise and answered as if it had some. This test
 * reads the real call sites instead of trusting the map, so a new agent added
 * with `instrumentAgent('new_agent', ...)` and no skills entry fails here
 * instead of quietly shipping a thinner answer.
 *
 * It also checks the other direction: a mapped path that does not exist on disk
 * loads as `null` in the runtime loader and disappears without a warning.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { AGENT_SKILL_REGISTRY } from '@/src/lib/agent-skills/registry';

const repoRoot = process.cwd();
const skillsRoot = path.join(repoRoot, '.agents', 'skills');
const srcRoot = path.join(repoRoot, 'src');

/** Every agent name actually passed to `instrumentAgent(...)` in src/. */
function runtimeAgentNames(): string[] {
  const names = new Set<string>();
  const callPattern = /instrumentAgent\(\s*'([a-z0-9_]+)'/g;

  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!entry.name.endsWith('.ts') && !entry.name.endsWith('.tsx')) continue;
      const text = readFileSync(full, 'utf8');
      for (const match of text.matchAll(callPattern)) names.add(match[1]);
    }
  };

  walk(srcRoot);
  return [...names].sort();
}

const runtimeAgents = runtimeAgentNames();

describe('agent skills registry', () => {
  it('finds the runtime call sites at all', () => {
    // Guards the test itself: if the call pattern changes, this suite would
    // otherwise pass on an empty list and prove nothing.
    expect(runtimeAgents.length).toBeGreaterThan(40);
  });

  it('gives every runtime agent at least one skill', () => {
    const uncovered = runtimeAgents.filter(
      (name) => (AGENT_SKILL_REGISTRY[name as keyof typeof AGENT_SKILL_REGISTRY] ?? []).length === 0,
    );
    expect(uncovered, `agents calling instrumentAgent with no skills: ${uncovered.join(', ')}`).toEqual([]);
  });

  it('points every skill at a SKILL.md that exists on disk', () => {
    const missing: string[] = [];
    for (const [agent, paths] of Object.entries(AGENT_SKILL_REGISTRY)) {
      for (const rel of paths) {
        if (!rel.endsWith('/SKILL.md')) missing.push(`${agent}: ${rel} (does not end in /SKILL.md)`);
        else if (!existsSync(path.join(skillsRoot, rel))) missing.push(`${agent}: ${rel} (file not found)`);
      }
    }
    expect(missing, `broken skill paths:\n${missing.join('\n')}`).toEqual([]);
  });

  it('keeps each agent prompt within a skill budget', () => {
    // The loader injects a name, a description and a ~280-char summary per
    // skill, so a long list is prompt weight the founder pays for on every
    // message. 10 is the ceiling; cto_agent sits at 9 today. Only agents that
    // actually run are counted: a map entry nothing calls injects nothing.
    const heavy = Object.entries(AGENT_SKILL_REGISTRY)
      .filter(([agent]) => runtimeAgents.includes(agent))
      .filter(([, paths]) => paths.length > 10)
      .map(([agent, paths]) => `${agent}: ${paths.length}`);
    expect(heavy, `agents over the skill budget: ${heavy.join(', ')}`).toEqual([]);
  });

  it('does not repeat a skill inside one agent', () => {
    const dupes: string[] = [];
    for (const [agent, paths] of Object.entries(AGENT_SKILL_REGISTRY)) {
      if (new Set(paths).size !== paths.length) dupes.push(agent);
    }
    expect(dupes, `agents with duplicate skills: ${dupes.join(', ')}`).toEqual([]);
  });
});

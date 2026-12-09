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
 * It also checks the other direction, against the artifact that actually ships.
 *
 * The runtime used to read `.agents/skills` from disk at request time, and
 * `next.config.ts` excludes `.agents/**` from output file tracing, so on Vercel
 * every agent received an empty skill prompt with nothing in the logs to say so.
 * The skills now ship as `compiled-skills.generated.ts` (built by
 * `npm run skills:compile`), and these tests read that file - the production
 * artifact - rather than the folders, plus one freshness check so a stale
 * artifact fails here instead of quietly thinning a prompt.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { AGENT_SKILL_REGISTRY } from '@/src/lib/agent-skills/registry';
import { COMPILED_SKILLS, COMPILED_SKILLS_STATS } from '@/src/lib/agent-skills/compiled-skills.generated';
import { parseSkill } from '@/src/lib/agent-skills/parse-skill';
import { getBootstrapSkillsAddon } from '@/src/lib/agent-skills/runtime-loader';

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

  it('ships every registered skill in the compiled artifact', () => {
    const missing: string[] = [];
    for (const [agent, paths] of Object.entries(AGENT_SKILL_REGISTRY)) {
      for (const rel of paths) {
        if (!rel.endsWith('/SKILL.md')) {
          missing.push(`${agent}: ${rel} (does not end in /SKILL.md)`);
          continue;
        }
        const raw = COMPILED_SKILLS[rel];
        if (!raw) {
          missing.push(`${agent}: ${rel} (not in compiled-skills.generated.ts)`);
          continue;
        }
        const parsed = JSON.parse(raw) as { name?: string; description?: string; summary?: string };
        if (!parsed.name?.trim()) missing.push(`${agent}: ${rel} (empty name)`);
        if (!parsed.description?.trim()) missing.push(`${agent}: ${rel} (empty description)`);
      }
    }
    expect(missing, `broken skill paths:\n${missing.join('\n')}`).toEqual([]);
  });

  it('holds nothing the registry does not ask for', () => {
    const registered = new Set(Object.values(AGENT_SKILL_REGISTRY).flat());
    const extra = Object.keys(COMPILED_SKILLS).filter((rel) => !registered.has(rel));
    expect(extra, `artifact entries no agent uses: ${extra.join(', ')}`).toEqual([]);
    expect(COMPILED_SKILLS_STATS.skills).toBe(Object.keys(COMPILED_SKILLS).length);
  });

  it('is not stale: every shipped skill still parses to what its file says', () => {
    const drift: string[] = [];
    for (const rel of Object.keys(COMPILED_SKILLS)) {
      const abs = path.join(skillsRoot, rel);
      if (!existsSync(abs)) {
        drift.push(`${rel}: in the artifact, missing on disk`);
        continue;
      }
      const fresh = parseSkill(rel, readFileSync(abs, 'utf8'));
      if (JSON.stringify(fresh) !== COMPILED_SKILLS[rel]) {
        drift.push(`${rel}: artifact differs from the file (run npm run skills:compile)`);
      }
    }
    expect(drift, `stale compiled skills:\n${drift.join('\n')}`).toEqual([]);
  });

  it('loads an agent prompt from the artifact, with no filesystem in the path', () => {
    // The whole point of the artifact: this call used to hit disk and return
    // nothing on Vercel.
    const addon = getBootstrapSkillsAddon('ceo_agent');
    expect(addon.length).toBeGreaterThan(100);
    expect(addon).toContain('مهارات الخبرة');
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

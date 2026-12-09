/**
 * Compiles `.agents/skills` into a static TypeScript module.
 *
 * Why this exists: the runtime loader used to `readFileSync` a `SKILL.md` at
 * request time. `next.config.ts` excludes `.agents/**` from output file
 * tracing, so on Vercel the file is not in the function bundle and every agent
 * received an empty skill prompt (`null`) with nothing in the logs to say so.
 * A build-time module removes the filesystem from the request path entirely.
 *
 * What it emits: `src/lib/agent-skills/compiled-skills.generated.ts`, one entry
 * per registered skill, keyed by the same relative path the registry uses. The
 * value is the parsed record as JSON - the name, the description and the ~600
 * character summary, which is everything the prompt ever carried. The raw
 * markdown is not shipped: only the injected part is.
 *
 * It fails loudly. A registered path that is missing, or a skill with no
 * description, stops the build instead of silently thinning an agent's prompt.
 *
 * Run: `npm run skills:compile` (also runs as `prebuild`).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AGENT_SKILL_REGISTRY } from '../src/lib/agent-skills/registry';
import { parseSkill, type ParsedSkill } from '../src/lib/agent-skills/parse-skill';

const ROOT = process.cwd();
const SKILLS_ROOT = path.join(ROOT, '.agents', 'skills');
const OUT_FILE = path.join(ROOT, 'src', 'lib', 'agent-skills', 'compiled-skills.generated.ts');

/** Every registered path, once, sorted so the artifact is byte-stable. */
function registeredPaths(): string[] {
  const all = new Set<string>();
  for (const paths of Object.values(AGENT_SKILL_REGISTRY)) {
    for (const rel of paths) all.add(rel);
  }
  return [...all].sort();
}

function main(): void {
  const paths = registeredPaths();
  const problems: string[] = [];
  const compiled: Record<string, ParsedSkill> = {};

  for (const rel of paths) {
    const abs = path.join(SKILLS_ROOT, rel);
    if (!existsSync(abs)) {
      problems.push(`missing on disk: ${rel}`);
      continue;
    }
    const parsed = parseSkill(rel, readFileSync(abs, 'utf8'));
    if (!parsed) {
      problems.push(`no description in frontmatter: ${rel}`);
      continue;
    }
    compiled[rel] = parsed;
  }

  if (problems.length > 0) {
    console.error(`skills:compile failed with ${problems.length} problem(s):`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }

  const lines: string[] = [];
  lines.push('/**');
  lines.push(' * GENERATED FILE - do not edit by hand.');
  lines.push(' *');
  lines.push(' * Produced by `npm run skills:compile` (scripts/compile-skills.ts) from the');
  lines.push(' * paths in `src/lib/agent-skills/registry.ts` and the matching');
  lines.push(' * `.agents/skills/.../SKILL.md` files. It exists so the runtime never reads');
  lines.push(' * the filesystem: `.agents/**` is excluded from output file tracing, and a');
  lines.push(' * `readFileSync` there returned nothing on Vercel.');
  lines.push(' *');
  lines.push(' * Each value is the parsed skill as JSON - name, description and the');
  lines.push(' * summary the prompt carries. `test/agent-skills-coverage.test.ts` fails if');
  lines.push(' * this file drifts from the registry or from the files on disk.');
  lines.push(' */');
  lines.push('');
  lines.push('export const COMPILED_SKILLS: Record<string, string> = {');
  for (const rel of Object.keys(compiled)) {
    const record = compiled[rel] as ParsedSkill;
    const value = JSON.stringify({
      name: record.name,
      description: record.description,
      summary: record.summary,
    });
    lines.push(`  ${JSON.stringify(rel)}: ${JSON.stringify(value)},`);
  }
  lines.push('};');
  lines.push('');
  lines.push('/** What the artifact holds, for diagnostics and tests. */');
  lines.push('export const COMPILED_SKILLS_STATS = {');
  lines.push(`  skills: ${Object.keys(compiled).length},`);
  lines.push(`  agents: ${Object.keys(AGENT_SKILL_REGISTRY).length},`);
  lines.push('} as const;');
  lines.push('');

  const next = lines.join('\n');
  const previous = existsSync(OUT_FILE) ? readFileSync(OUT_FILE, 'utf8') : '';
  if (previous !== next) writeFileSync(OUT_FILE, next, 'utf8');

  console.log(
    `skills:compile - ${Object.keys(compiled).length} skills for ${Object.keys(AGENT_SKILL_REGISTRY).length} agents` +
      `${previous === next ? ' (unchanged)' : ' (written)'} -> ${path.relative(ROOT, OUT_FILE)}`,
  );
}

main();

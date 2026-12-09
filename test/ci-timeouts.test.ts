import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

/**
 * Every CI job has a ceiling.
 *
 * NEEDS_HUMAN #17 was "CI jobs have no timeout", and it was fixed by adding
 * `timeout-minutes` to every job by hand. Nothing stopped the next job from
 * being added without one, and an unbounded job is exactly what made #251 sit
 * `in_progress` for twelve minutes with the agent unable to cancel it (item 19,
 * the token has no Actions write scope).
 *
 * Measured on 2026-12-09 for context: fifteen Playwright E2E runs, fourteen of
 * them between 1.5 and 2.4 minutes, one at 7.2. The ceiling is not there because
 * the job is slow; it is there because a job with no ceiling has no end.
 */
const WORKFLOW_DIR = '.github/workflows';

interface Job {
  name: string;
  timeout: number | null;
}

function jobsIn(file: string): Job[] {
  const lines = readFileSync(file, 'utf8').split('\n');
  const jobs: Job[] = [];
  let inJobs = false;
  let current: Job | null = null;
  for (const line of lines) {
    if (/^jobs:\s*$/.test(line)) {
      inJobs = true;
      continue;
    }
    if (!inJobs) continue;
    // A top-level key after `jobs:` ends the section.
    if (/^\S/.test(line) && line.trim().length > 0) break;
    const jobMatch = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (jobMatch) {
      if (current) jobs.push(current);
      current = { name: jobMatch[1]!, timeout: null };
      continue;
    }
    const timeoutMatch = /^\s+timeout-minutes:\s*(\d+)\s*$/.exec(line);
    if (timeoutMatch && current) current.timeout = Number(timeoutMatch[1]);
  }
  if (current) jobs.push(current);
  return jobs;
}

describe('CI jobs are bounded', () => {
  const files = readdirSync(WORKFLOW_DIR)
    .filter((f) => /\.ya?ml$/.test(f))
    .map((f) => path.join(WORKFLOW_DIR, f));

  it('finds the workflows', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it('every job declares timeout-minutes', () => {
    const unbounded: string[] = [];
    for (const file of files) {
      const jobs = jobsIn(file);
      expect(jobs.length, `${file} has no jobs`).toBeGreaterThan(0);
      for (const job of jobs) {
        if (job.timeout === null) unbounded.push(`${file}: ${job.name}`);
      }
    }
    expect(unbounded, 'add timeout-minutes to these jobs').toEqual([]);
  });

  it('no ceiling is so long it stops being a ceiling', () => {
    const tooLong: string[] = [];
    for (const file of files) {
      for (const job of jobsIn(file)) {
        if (job.timeout !== null && job.timeout > 60) tooLong.push(`${file}: ${job.name} ${job.timeout}m`);
      }
    }
    expect(tooLong).toEqual([]);
  });
});

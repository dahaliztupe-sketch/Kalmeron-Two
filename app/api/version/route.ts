/**
 * GET /api/version — which commit is actually serving this request.
 *
 * Verifying a deploy used to mean guessing: health returns 200 on the old
 * deployment just as readily as the new one, so "deployed" could not be proven
 * from outside. Vercel exposes the commit on the deployment as environment
 * variables; this returns them, and nothing else.
 *
 * No secrets: the values are a public repository's commit SHA and branch name.
 */
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    {
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
      commitFull: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
      ref: process.env.VERCEL_GIT_COMMIT_REF ?? null,
      repo: process.env.VERCEL_GIT_REPO_SLUG ?? null,
      env: process.env.VERCEL_ENV ?? null,
      deploymentId: process.env.VERCEL_DEPLOYMENT_ID ?? null,
      region: process.env.VERCEL_REGION ?? null,
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0', 'X-Robots-Tag': 'noindex' } },
  );
}

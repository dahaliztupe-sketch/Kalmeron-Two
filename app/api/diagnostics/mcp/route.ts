import { NextRequest, NextResponse } from "next/server";
import { runMcpDiagnostics } from "@/src/lib/mcp/diagnostics";
import { logger } from "@/src/lib/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Not a public endpoint. It runs a real MCP call with the deployment's token, so
 * it is gated on the same CRON_SECRET the internal jobs use, and fails closed
 * when that secret is not set.
 */
function authorized(req: NextRequest, secret: string): boolean {
  if (req.headers.get("Authorization") === `Bearer ${secret}`) return true;
  if (req.headers.get("x-cron-secret") === secret) return true;
  return false;
}

async function handle(req: NextRequest): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "diagnostics_disabled" }, { status: 503 });
  if (!authorized(req, secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const agent = url.searchParams.get("agent") ?? "cto_agent";
  const sampleTool = url.searchParams.get("tool") ?? undefined;
  const owner = url.searchParams.get("owner");
  const repo = url.searchParams.get("repo");

  // Only the arguments a read-only listing needs. Nothing here can write.
  const args: Record<string, unknown> = {};
  if (owner) args.owner = owner;
  if (repo) args.repo = repo;

  try {
    const result = await runMcpDiagnostics({ agent, sampleTool, args });
    logger.info({ event: "mcp_diagnostics", agent, ok: result.ok, tools: result.tools.length }, "mcp_diagnostics");
    return NextResponse.json(result, { status: result.ok ? 200 : 503 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn({ event: "mcp_diagnostics_failed", agent, message: message.slice(0, 200) }, "mcp_diagnostics_failed");
    return NextResponse.json({ ok: false, error: message.slice(0, 200) }, { status: 500 });
  }
}

export const GET = handle;

/**
 * One honest answer to "does the GitHub MCP server really work from here?".
 *
 * The catalog entry for GitHub stays "planned" until a real call succeeds in a
 * deployment. Listing tools proves a session opened; it does not prove a tool
 * ran. So this runs both: it lists what the agent may call, then calls one
 * read-only tool and reports what came back, in a shape that carries no token
 * and no repository content beyond a short preview.
 *
 * It cannot call a write tool even if asked: `callAgentTool` refuses any name
 * outside the agent's read-only list, and this only ever picks a `list_*` tool.
 */
import { agentTools, callAgentTool } from "./agent-tools";
import type { McpClient } from "./client";

export interface McpDiagnosticsResult {
  ok: boolean;
  agent: string;
  /** Namespaced names the agent may call, read-only by construction. */
  tools: string[];
  sample: { tool: string; ok: boolean; textLength: number; preview: string } | null;
  reason: string | null;
}

const PREVIEW_CHARS = 200;

export async function runMcpDiagnostics(opts: {
  agent?: string;
  env?: Record<string, string | undefined>;
  makeClient?: (serverId: string) => McpClient;
  /** Ask for a specific read-only tool; ignored if it is not in the agent's list. */
  sampleTool?: string;
  args?: Record<string, unknown>;
} = {}): Promise<McpDiagnosticsResult> {
  const agent = opts.agent ?? "cto_agent";
  const env = opts.env ?? process.env;

  const listed = await agentTools(agent, env, opts.makeClient);
  const tools = listed.tools.map((t) => t.name);
  if (tools.length === 0) {
    return { ok: false, agent, tools, sample: null, reason: listed.degradedReason ?? "no tools" };
  }

  const requested = opts.sampleTool && tools.includes(opts.sampleTool) ? opts.sampleTool : null;
  const chosen = requested ?? tools.find((n) => /__list_/.test(n)) ?? null;
  if (!chosen) {
    return { ok: true, agent, tools, sample: null, reason: "no read-only list tool to sample" };
  }

  try {
    const result = await callAgentTool(agent, chosen, opts.args ?? {}, env, opts.makeClient);
    return {
      ok: !result.isError,
      agent,
      tools,
      sample: {
        tool: chosen,
        ok: !result.isError,
        textLength: result.text.length,
        preview: result.text.slice(0, PREVIEW_CHARS),
      },
      reason: result.isError ? result.text.slice(0, PREVIEW_CHARS) : null,
    };
  } catch (error) {
    return {
      ok: false,
      agent,
      tools,
      sample: null,
      reason: error instanceof Error ? error.message : "sample call failed",
    };
  }
}

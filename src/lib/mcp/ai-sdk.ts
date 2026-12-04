/**
 * MCP tools in the shape the AI SDK wants.
 *
 * The agent runtime calls models through `generateText` from `ai`, so a tool is
 * `tool({ description, inputSchema, execute })`. This module is the only place
 * that knows both halves: it asks `agentTools` what an agent may call and wraps
 * each descriptor so a model tool call runs through the scoped MCP client.
 *
 * Listing tools costs a network round trip, so the list is cached for five
 * minutes per agent. A tool call itself is never cached.
 */
import { jsonSchema, tool, type JSONSchema7, type ToolSet } from "ai";
import { agentTools, callAgentTool } from "./agent-tools";
import { connectForAgent } from "./servers";
import type { McpClient } from "./client";

const LIST_TTL_MS = 5 * 60_000;

interface CachedList {
  at: number;
  tools: ToolSet;
  degradedReason: string | null;
}

const cache = new Map<string, CachedList>();

/** Test seam: forget every cached tool list. */
export function clearMcpToolCache(): void {
  cache.clear();
}

export interface AiSdkTools {
  /** Empty when the agent has no wired server or no token. */
  tools: ToolSet;
  /** Why the list is empty or short, in words. Null when nothing is wrong. */
  degradedReason: string | null;
}

export async function mcpToolsForModel(
  agent: string,
  env: Record<string, string | undefined> = process.env,
  makeClient: (serverId: string) => McpClient = (serverId) => connectForAgent(agent, serverId, env),
): Promise<AiSdkTools> {
  const now = Date.now();
  const hit = cache.get(agent);
  if (hit && now - hit.at < LIST_TTL_MS) {
    return { tools: hit.tools, degradedReason: hit.degradedReason };
  }

  const listed = await agentTools(agent, env, makeClient);
  const tools: ToolSet = {};
  for (const descriptor of listed.tools) {
    tools[descriptor.name] = tool({
      description: descriptor.description,
      inputSchema: jsonSchema(descriptor.inputSchema as JSONSchema7),
      execute: async (args: unknown) => {
        const result = await callAgentTool(
          agent,
          descriptor.name,
          (args ?? {}) as Record<string, unknown>,
          env,
          makeClient,
        );
        // A tool that failed still has to reach the model as text, or the model
        // invents a reason for the silence.
        return result.isError ? `خطأ من ${descriptor.serverId}: ${result.text}` : result.text;
      },
    });
  }

  cache.set(agent, { at: now, tools, degradedReason: listed.degradedReason });
  return { tools, degradedReason: listed.degradedReason };
}

/**
 * Same as `mcpToolsForModel`, but never throws.
 *
 * An agent run must not fail because a vendor server is down or a token is
 * missing. It loses the tools and carries on, and the reason is available for
 * logging so a silent downgrade does not become a permanent mystery.
 */
export async function safeMcpTools(
  agent: string,
  env: Record<string, string | undefined> = process.env,
  makeClient?: (serverId: string) => McpClient,
): Promise<AiSdkTools> {
  try {
    return await mcpToolsForModel(agent, env, makeClient);
  } catch (error) {
    return {
      tools: {},
      degradedReason: error instanceof Error ? error.message : "mcp tools unavailable",
    };
  }
}

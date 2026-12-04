/**
 * The seam between the MCP client and an agent run.
 *
 * Two functions, deliberately provider-agnostic: `agentTools` says what one
 * agent may call, `callAgentTool` runs one call through that agent's scoped
 * client. The chat path can map these descriptors into whatever tool format the
 * model provider wants without knowing anything about MCP.
 *
 * The failure this prevents: an agent that believes it has GitHub access when
 * the token is missing, then answers about a repository from memory and sounds
 * certain. `agentTools` reports the reason instead of quietly returning [].
 */
import type { McpClient, McpTool } from "./client";
import { MCP_SERVERS, connectForAgent, mcpAvailability, mcpServersForAgent } from "./servers";

/** One callable tool, in a shape any provider adapter can consume. */
export interface AgentTool {
  /** Namespaced so two servers cannot collide on the same tool name. */
  name: string;
  description: string;
  /** JSON Schema for the arguments, straight from the server. */
  inputSchema: unknown;
  /** Which server answers it. */
  serverId: string;
  /** The server's own tool name. */
  serverTool: string;
}

export interface AgentToolsResult {
  tools: AgentTool[];
  /** Null when every wired server answered; otherwise why a tool list is short. */
  degradedReason: string | null;
}

/**
 * Every tool the agent may call right now.
 *
 * A server that is not wired for this agent contributes nothing. A wired server
 * with no token, or one that fails to answer, contributes nothing and puts the
 * reason in `degradedReason` — the run continues, it just does not pretend.
 */
export async function agentTools(
  agent: string,
  env: Record<string, string | undefined> = process.env,
  makeClient: (serverId: string) => McpClient = (serverId) => connectForAgent(agent, serverId, env),
): Promise<AgentToolsResult> {
  const tools: AgentTool[] = [];
  const reasons: string[] = [];

  for (const server of mcpServersForAgent(agent)) {
    const availability = mcpAvailability(server.id, env);
    if (!availability.ready) {
      reasons.push(`${server.id}: ${availability.reason}`);
      continue;
    }
    try {
      const listed: McpTool[] = await makeClient(server.id).listTools();
      for (const tool of listed) {
        if (!server.allowTool(tool.name)) continue;
        tools.push({
          name: `${server.id}__${tool.name}`,
          description: tool.description ?? tool.name,
          inputSchema: tool.inputSchema ?? { type: "object", properties: {} },
          serverId: server.id,
          serverTool: tool.name,
        });
      }
    } catch (error) {
      reasons.push(`${server.id}: ${error instanceof Error ? error.message : "failed to list tools"}`);
    }
  }

  return { tools, degradedReason: reasons.length ? reasons.join("; ") : null };
}

/**
 * Runs one tool call for one agent.
 *
 * Refuses a tool that was not in this agent's list rather than passing it
 * through: the model chooses the name, and a name it invented must not become a
 * call on a server the agent was never scoped to.
 */
export async function callAgentTool(
  agent: string,
  toolName: string,
  args: Record<string, unknown>,
  env: Record<string, string | undefined> = process.env,
  makeClient: (serverId: string) => McpClient = (serverId) => connectForAgent(agent, serverId, env),
): Promise<{ text: string; isError: boolean }> {
  const separator = toolName.indexOf("__");
  if (separator < 1) throw new Error(`${toolName} is not a namespaced tool name`);
  const serverId = toolName.slice(0, separator);
  const serverTool = toolName.slice(separator + 2);

  if (!MCP_SERVERS[serverId]?.agents.includes(agent)) {
    throw new Error(`${agent} may not call ${serverId}`);
  }

  if (!MCP_SERVERS[serverId]!.allowTool(serverTool)) {
    throw new Error(`${serverTool} is not a read-only tool on ${serverId}`);
  }

  const result = await makeClient(serverId).callTool(serverTool, args);
  return { text: result.text, isError: result.isError };
}

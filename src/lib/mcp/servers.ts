/**
 * Which MCP servers the runtime can actually open a session with, and for whom.
 *
 * The rule the catalog enforces is the rule here: a server is usable only when
 * there is a client for it and a token for it. GitHub is the only one wired so
 * far; the other six stay in `MCP_CANDIDATES` as plans until someone builds and
 * verifies them one at a time.
 *
 * Scoping is by agent, not global. `cfo_agent` may open the finance server and
 * nothing else: a tool list that one agent can reach is not a tool list the
 * whole company should hold. One server can be scoped to several agents when
 * they share the job it serves (the technical department reads GitHub), but
 * every name in `agents` is a deliberate grant, not a default.
 */
import { MCP_CANDIDATES, type McpCandidate } from "@/src/lib/integrations/catalog";
import { McpClient, type McpClientOptions } from "./client";

export interface McpServerConfig {
  /** Matches the `id` in `MCP_CANDIDATES`. */
  id: string;
  /** Streamable HTTP endpoint, verified against the vendor's docs. */
  url: string;
  /** Environment variable that holds the bearer token. Never a literal token. */
  tokenEnv: string;
  /** Agent slugs allowed to open a session with this server. */
  agents: string[];
  /**
   * Which of the server's tools an agent may see or call. Read-only by name:
   * a token scope is the second lock, this is the first, so a write tool is
   * never offered to a model even if the token would allow it.
   */
  allowTool: (toolName: string) => boolean;
}

/** get_*, list_* and search_* only. Everything else on a vendor server can write. */
export const READ_ONLY_TOOL = (name: string): boolean => /^(get|list|search)_/.test(name);

export const MCP_SERVERS: Record<string, McpServerConfig> = {
  "github-mcp": {
    id: "github-mcp",
    url: "https://api.githubcopilot.com/mcp/",
    tokenEnv: "GITHUB_MCP_TOKEN",
    agents: ["cto_agent", "devops_engineer", "qa_manager"],
    allowTool: READ_ONLY_TOOL,
  },
};

export interface McpAvailability {
  id: string;
  /** True only when a client exists and a token is present in this process. */
  ready: boolean;
  /** Why it is not ready, in words a founder could read. */
  reason: string | null;
}

/** Whether this process can open a session with one server right now. */
export function mcpAvailability(
  serverId: string,
  env: Record<string, string | undefined> = process.env,
): McpAvailability {
  const server = MCP_SERVERS[serverId];
  if (!server) return { id: serverId, ready: false, reason: "no client in this runtime yet" };
  if (!env[server.tokenEnv]) {
    return { id: serverId, ready: false, reason: `${server.tokenEnv} is not set` };
  }
  return { id: serverId, ready: true, reason: null };
}

/** The servers an agent may use, from the catalog, filtered to what is wired. */
export function mcpServersForAgent(agent: string): McpServerConfig[] {
  return MCP_CANDIDATES.filter(
    (c: McpCandidate) => c.agents.includes(agent) && MCP_SERVERS[c.id]?.agents.includes(agent),
  ).map((c) => MCP_SERVERS[c.id]!);
}

/**
 * Opens a session for one agent against one server.
 *
 * Throws rather than silently returning an empty tool list: an agent that
 * believes it has GitHub access and quietly does not will answer from memory
 * and sound confident about a repository it never read.
 */
export function connectForAgent(
  agent: string,
  serverId: string,
  env: Record<string, string | undefined> = process.env,
  overrides: Partial<McpClientOptions> = {},
): McpClient {
  const server = MCP_SERVERS[serverId];
  if (!server) throw new Error(`No MCP client for ${serverId}`);
  if (!server.agents.includes(agent)) {
    throw new Error(`${agent} is not scoped to ${serverId}`);
  }
  const token = env[server.tokenEnv];
  if (!token) throw new Error(`${server.tokenEnv} is not set, so ${serverId} cannot be opened`);
  return new McpClient({ url: server.url, token, ...overrides });
}

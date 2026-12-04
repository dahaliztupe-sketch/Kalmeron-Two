/**
 * A minimal MCP client for the agent runtime.
 *
 * The catalog has listed vendor MCP servers as "planned" since the research
 * pass, and the reason was always the same: nothing in the runtime could speak
 * the protocol. This is that missing piece — Streamable HTTP, JSON-RPC 2.0,
 * three calls deep: `initialize`, `tools/list`, `tools/call`.
 *
 * Deliberately small. No sampling, no resources, no prompts, no SSE stream
 * kept open between calls: every request is one POST and one answer. The
 * servers we care about (GitHub, Sentry, Linear, Notion) all answer that way,
 * and a client nobody can read is worse than a client that does less.
 *
 * Proven against the live GitHub server on 2026-12-04: `initialize` returned
 * `github-mcp-server` with a session id, `tools/list` returned 46 tools.
 */

export interface McpTool {
  name: string;
  description?: string;
  inputSchema?: unknown;
}

export interface McpToolResult {
  /** The text the tool produced, joined across content blocks. */
  text: string;
  /** True when the server marked the result as an error. */
  isError: boolean;
  /** The raw content blocks, for callers that need structure. */
  content: unknown[];
}

export interface McpClientOptions {
  /** The server's Streamable HTTP endpoint. */
  url: string;
  /** Bearer token, or null when the server needs none. */
  token?: string | null;
  /** Per-request timeout. Defaults to 20s; a hung tool call must not hang a run. */
  timeoutMs?: number;
  /** Injected for tests. */
  fetchImpl?: typeof fetch;
  clientName?: string;
  clientVersion?: string;
}

export class McpError extends Error {
  constructor(
    message: string,
    readonly code?: number | string,
  ) {
    super(message);
    this.name = "McpError";
  }
}

interface RpcMessage {
  id?: number | string;
  result?: unknown;
  error?: { code?: number; message?: string };
}

const PROTOCOL_VERSION = "2025-06-18";

/** Reads either a plain JSON body or an SSE body into RPC messages. */
function parseBody(text: string, contentType: string | null): RpcMessage[] {
  if (!text.trim()) return [];
  if ((contentType ?? "").includes("text/event-stream")) {
    const messages: RpcMessage[] = [];
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      messages.push(JSON.parse(payload) as RpcMessage);
    }
    return messages;
  }
  const parsed = JSON.parse(text) as RpcMessage | RpcMessage[];
  return Array.isArray(parsed) ? parsed : [parsed];
}

export class McpClient {
  private readonly url: string;
  private readonly token: string | null;
  private readonly timeoutMs: number;
  private readonly doFetch: typeof fetch;
  private readonly clientName: string;
  private readonly clientVersion: string;
  private sessionId: string | null = null;
  private nextId = 1;

  constructor(options: McpClientOptions) {
    this.url = options.url;
    this.token = options.token ?? null;
    this.timeoutMs = options.timeoutMs ?? 20_000;
    this.doFetch = options.fetchImpl ?? fetch;
    this.clientName = options.clientName ?? "kalmeron-agent-runtime";
    this.clientVersion = options.clientVersion ?? "0.1.0";
  }

  get session(): string | null {
    return this.sessionId;
  }

  private async post(body: Record<string, unknown>): Promise<{ status: number; messages: RpcMessage[] }> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (this.sessionId) headers["Mcp-Session-Id"] = this.sessionId;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.doFetch(this.url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const session = res.headers.get("mcp-session-id");
      if (session) this.sessionId = session;
      const text = await res.text();
      if (!res.ok) {
        throw new McpError(`MCP server answered ${res.status}: ${text.slice(0, 300)}`, res.status);
      }
      return { status: res.status, messages: parseBody(text, res.headers.get("content-type")) };
    } catch (error) {
      if (error instanceof McpError) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw new McpError(`MCP request timed out after ${this.timeoutMs}ms`);
      }
      throw new McpError(error instanceof Error ? error.message : "MCP request failed");
    } finally {
      clearTimeout(timer);
    }
  }

  private async request(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
    const id = this.nextId++;
    const { messages } = await this.post({ jsonrpc: "2.0", id, method, params });
    const answer = messages.find((m) => m.id === id);
    if (!answer) throw new McpError(`MCP server sent no answer to ${method}`);
    if (answer.error) {
      throw new McpError(answer.error.message ?? `MCP error in ${method}`, answer.error.code);
    }
    return answer.result;
  }

  /** Opens a session. Safe to call twice; the second call is a no-op. */
  async connect(): Promise<{ name: string; version: string }> {
    if (this.sessionId) return { name: this.clientName, version: this.clientVersion };
    const result = (await this.request("initialize", {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: this.clientName, version: this.clientVersion },
    })) as { serverInfo?: { name?: string; version?: string } };
    // The spec requires this notification before any other request.
    await this.post({ jsonrpc: "2.0", method: "notifications/initialized" });
    return {
      name: result?.serverInfo?.name ?? "unknown",
      version: result?.serverInfo?.version ?? "unknown",
    };
  }

  async listTools(): Promise<McpTool[]> {
    await this.connect();
    const result = (await this.request("tools/list")) as { tools?: McpTool[] };
    return result?.tools ?? [];
  }

  async callTool(name: string, args: Record<string, unknown> = {}): Promise<McpToolResult> {
    await this.connect();
    const result = (await this.request("tools/call", { name, arguments: args })) as {
      content?: unknown[];
      isError?: boolean;
    };
    const content = Array.isArray(result?.content) ? result.content : [];
    const text = content
      .map((block) => {
        const b = block as { type?: string; text?: string };
        return b?.type === "text" && typeof b.text === "string" ? b.text : "";
      })
      .filter(Boolean)
      .join("\n");
    return { text, isError: result?.isError === true, content };
  }
}

import { describe, it, expect, vi } from "vitest";
import { McpClient, McpError } from "@/src/lib/mcp/client";
import {
  MCP_SERVERS,
  mcpAvailability,
  mcpServersForAgent,
  connectForAgent,
} from "@/src/lib/mcp/servers";
import { MCP_CANDIDATES } from "@/src/lib/integrations/catalog";

/**
 * The client is the thing the whole MCP plan hangs on, so it is tested against
 * a fake transport rather than a vendor: no network, no token, deterministic.
 * A real session against the live GitHub server is the other half of the proof
 * and cannot live in a unit test.
 */
type Handler = (body: Record<string, unknown>, headers: Record<string, string>) => Response;

function fakeFetch(handler: Handler) {
  return vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    const headers = (init?.headers ?? {}) as Record<string, string>;
    return handler(body, headers);
  }) as unknown as typeof fetch;
}

const json = (payload: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "content-type": "application/json", ...headers },
  });

/** Answers initialize / notifications / tools/list / tools/call like a server would. */
function standardServer(overrides: Record<string, unknown> = {}): Handler {
  return (body) => {
    const method = body.method as string;
    if (method === "initialize") {
      return json(
        {
          jsonrpc: "2.0",
          id: body.id,
          result: { protocolVersion: "2025-06-18", serverInfo: { name: "fake-server", version: "1.0.0" } },
        },
        { "mcp-session-id": "sess-1" },
      );
    }
    if (method === "notifications/initialized") return new Response("", { status: 202 });
    if (method === "tools/list") {
      return json({ jsonrpc: "2.0", id: body.id, result: { tools: [{ name: "list_issues" }] } });
    }
    if (method === "tools/call") {
      const answer = overrides.call ?? { content: [{ type: "text", text: "ok" }] };
      return json({ jsonrpc: "2.0", id: body.id, result: answer });
    }
    return json({ jsonrpc: "2.0", id: body.id, error: { code: -32601, message: "no such method" } });
  };
}

describe("mcp client", () => {
  it("opens a session, keeps the session id, and lists tools", async () => {
    const calls: Record<string, string>[] = [];
    const fetchImpl = fakeFetch((body, headers) => {
      calls.push({ method: String(body.method), session: headers["Mcp-Session-Id"] ?? "" });
      return standardServer()(body, headers);
    });
    const client = new McpClient({ url: "https://example.test/mcp", token: "t", fetchImpl });

    const info = await client.connect();
    expect(info.name).toBe("fake-server");
    expect(client.session).toBe("sess-1");

    const tools = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["list_issues"]);

    // initialize, the required notification, then tools/list — in that order.
    expect(calls.map((c) => c.method)).toEqual([
      "initialize",
      "notifications/initialized",
      "tools/list",
    ]);
    // The session id travels on everything after initialize.
    expect(calls[2]!.session).toBe("sess-1");
  });

  it("sends the bearer token and never a token it was not given", async () => {
    const seen: (string | undefined)[] = [];
    const fetchImpl = fakeFetch((body, headers) => {
      seen.push(headers.Authorization);
      return standardServer()(body, headers);
    });
    await new McpClient({ url: "https://example.test/mcp", token: "secret", fetchImpl }).listTools();
    expect(seen[0]).toBe("Bearer secret");

    seen.length = 0;
    await new McpClient({ url: "https://example.test/mcp", fetchImpl }).listTools();
    expect(seen.every((h) => h === undefined)).toBe(true);
  });

  it("reads an SSE answer as well as a JSON one", async () => {
    const fetchImpl = fakeFetch((body) => {
      if (body.method === "initialize") {
        return new Response(
          'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"serverInfo":{"name":"sse-server","version":"2"}}}\n\n',
          { status: 200, headers: { "content-type": "text/event-stream", "mcp-session-id": "s2" } },
        );
      }
      if (body.method === "notifications/initialized") return new Response("", { status: 202 });
      return new Response(
        'event: message\ndata: {"jsonrpc":"2.0","id":2,"result":{"tools":[{"name":"a"},{"name":"b"}]}}\n\n',
        { status: 200, headers: { "content-type": "text/event-stream" } },
      );
    });
    const tools = await new McpClient({ url: "https://example.test/mcp", fetchImpl }).listTools();
    expect(tools).toHaveLength(2);
  });

  it("turns a JSON-RPC error into an McpError instead of an empty result", async () => {
    const fetchImpl = fakeFetch((body) => {
      if (body.method === "initialize") {
        return json({ jsonrpc: "2.0", id: body.id, result: { serverInfo: { name: "s", version: "1" } } });
      }
      if (body.method === "notifications/initialized") return new Response("", { status: 202 });
      return json({ jsonrpc: "2.0", id: body.id, error: { code: -32602, message: "bad arguments" } });
    });
    await expect(
      new McpClient({ url: "https://example.test/mcp", fetchImpl }).callTool("x", {}),
    ).rejects.toThrow(McpError);
  });

  it("refuses an HTTP error with the status in the message", async () => {
    const fetchImpl = fakeFetch(() => new Response("nope", { status: 401 }));
    await expect(new McpClient({ url: "https://example.test/mcp", fetchImpl }).connect()).rejects.toThrow(
      /401/,
    );
  });

  it("gives up on a server that never answers", async () => {
    const fetchImpl = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("aborted");
            err.name = "AbortError";
            reject(err);
          });
        }),
    ) as unknown as typeof fetch;
    const client = new McpClient({ url: "https://example.test/mcp", fetchImpl, timeoutMs: 30 });
    await expect(client.connect()).rejects.toThrow(/timed out/);
  });

  it("joins text blocks and passes the error flag through", async () => {
    const fetchImpl = fakeFetch((body) => {
      if (body.method === "initialize") {
        return json({ jsonrpc: "2.0", id: body.id, result: { serverInfo: { name: "s", version: "1" } } });
      }
      if (body.method === "notifications/initialized") return new Response("", { status: 202 });
      return json({
        jsonrpc: "2.0",
        id: body.id,
        result: {
          isError: true,
          content: [
            { type: "text", text: "first" },
            { type: "image", data: "..." },
            { type: "text", text: "second" },
          ],
        },
      });
    });
    const result = await new McpClient({ url: "https://example.test/mcp", fetchImpl }).callTool("t", {
      a: 1,
    });
    expect(result.text).toBe("first\nsecond");
    expect(result.isError).toBe(true);
  });
});

describe("mcp server registry", () => {
  it("wires only servers that exist in the catalog", () => {
    const catalogIds = new Set<string>(MCP_CANDIDATES.map((c) => c.id));
    for (const id of Object.keys(MCP_SERVERS)) {
      expect(catalogIds.has(id), `${id} has a client but is not a catalog candidate`).toBe(true);
    }
  });

  it("scopes GitHub to the technical agent and to nobody else", () => {
    expect(mcpServersForAgent("cto_agent").map((s) => s.id)).toEqual(["github-mcp"]);
    expect(mcpServersForAgent("cfo_agent")).toEqual([]);
    expect(() => connectForAgent("cfo_agent", "github-mcp", { GITHUB_MCP_TOKEN: "x" })).toThrow(
      /not scoped/,
    );
  });

  it("is not ready until the token is present, and says why", () => {
    expect(mcpAvailability("github-mcp", {}).ready).toBe(false);
    expect(mcpAvailability("github-mcp", {}).reason).toContain("GITHUB_MCP_TOKEN");
    expect(mcpAvailability("github-mcp", { GITHUB_MCP_TOKEN: "x" }).ready).toBe(true);
    expect(mcpAvailability("stripe-mcp", { STRIPE: "x" }).reason).toMatch(/no client/);
  });

  it("never holds a token literal in the source", async () => {
    const src = await import("node:fs").then((fs) =>
      fs.promises.readFile("src/lib/mcp/servers.ts", "utf-8"),
    );
    expect(src).not.toMatch(/Bearer\s+[A-Za-z0-9_-]{20,}/);
    expect(src).toContain("tokenEnv");
  });
});

import { describe, it, expect, vi } from "vitest";
import { agentTools, callAgentTool } from "@/src/lib/mcp/agent-tools";
import type { McpClient } from "@/src/lib/mcp/client";

/**
 * The seam an agent run uses. Tested with a fake client so no network and no
 * token are involved; the live proof for the client itself lives in
 * `test/mcp-client.test.ts` and in the real GitHub session recorded in
 * docs/INTEGRATIONS.md.
 */
function fakeClient(overrides: Partial<McpClient> = {}): McpClient {
  return {
    listTools: vi.fn(async () => [
      { name: "list_issues", description: "List issues", inputSchema: { type: "object" } },
    ]),
    callTool: vi.fn(async () => ({ text: "done", isError: false, content: [] })),
    connect: vi.fn(async () => ({ name: "fake", version: "1" })),
    session: "s",
    ...overrides,
  } as unknown as McpClient;
}

const WITH_TOKEN = { GITHUB_MCP_TOKEN: "test-token" };

describe("agent tools", () => {
  it("namespaces the tools of the agent's own server", async () => {
    const client = fakeClient();
    const { tools, degradedReason } = await agentTools("cto_agent", WITH_TOKEN, () => client);
    expect(degradedReason).toBeNull();
    expect(tools).toHaveLength(1);
    expect(tools[0]).toMatchObject({
      name: "github-mcp__list_issues",
      serverId: "github-mcp",
      serverTool: "list_issues",
    });
  });

  it("says why it has no tools instead of pretending", async () => {
    const { tools, degradedReason } = await agentTools("cto_agent", {}, () => fakeClient());
    expect(tools).toEqual([]);
    expect(degradedReason).toContain("GITHUB_MCP_TOKEN");
  });

  it("survives a server that fails to list tools", async () => {
    const client = fakeClient({
      listTools: vi.fn(async () => {
        throw new Error("401 unauthorized");
      }),
    });
    const { tools, degradedReason } = await agentTools("cto_agent", WITH_TOKEN, () => client);
    expect(tools).toEqual([]);
    expect(degradedReason).toContain("401");
  });

  it("gives an agent with no wired server nothing, and no error", async () => {
    const { tools, degradedReason } = await agentTools("cfo_agent", WITH_TOKEN, () => fakeClient());
    expect(tools).toEqual([]);
    expect(degradedReason).toBeNull();
  });

  it("refuses a call on a server the agent is not scoped to", async () => {
    const client = fakeClient();
    await expect(
      callAgentTool("cfo_agent", "github-mcp__list_issues", {}, WITH_TOKEN, () => client),
    ).rejects.toThrow(/may not call/);
    expect(client.callTool).not.toHaveBeenCalled();
  });

  it("refuses a name the model invented", async () => {
    await expect(
      callAgentTool("cto_agent", "delete_everything", {}, WITH_TOKEN, () => fakeClient()),
    ).rejects.toThrow(/namespaced/);
  });

  it("runs a scoped call and passes the server's answer back", async () => {
    const client = fakeClient();
    const result = await callAgentTool(
      "cto_agent",
      "github-mcp__list_issues",
      { owner: "x" },
      WITH_TOKEN,
      () => client,
    );
    expect(result).toEqual({ text: "done", isError: false });
    expect(client.callTool).toHaveBeenCalledWith("list_issues", { owner: "x" });
  });

  it("never offers or runs a write tool", async () => {
    const client = fakeClient({
      listTools: vi.fn(async () => [
        { name: "list_issues" },
        { name: "create_pull_request" },
        { name: "add_issue_comment" },
        { name: "search_code" },
      ]),
    });
    const { tools } = await agentTools("cto_agent", WITH_TOKEN, () => client);
    expect(tools.map((t) => t.serverTool)).toEqual(["list_issues", "search_code"]);
    await expect(
      callAgentTool("cto_agent", "github-mcp__create_pull_request", {}, WITH_TOKEN, () => client),
    ).rejects.toThrow(/read-only/);
    expect(client.callTool).not.toHaveBeenCalled();
  });
});

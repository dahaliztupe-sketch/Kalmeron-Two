import { describe, it, expect, vi, beforeEach } from "vitest";
import { mcpToolsForModel, safeMcpTools, clearMcpToolCache } from "@/src/lib/mcp/ai-sdk";
import type { McpClient } from "@/src/lib/mcp/client";

function fakeClient(): McpClient {
  return {
    listTools: vi.fn(async () => [
      { name: "list_issues", description: "List issues", inputSchema: { type: "object", properties: {} } },
    ]),
    callTool: vi.fn(async () => ({ text: "3 issues", isError: false, content: [] })),
  } as unknown as McpClient;
}

describe("mcp tools for the model", () => {
  beforeEach(() => clearMcpToolCache());

  it("gives the technical agent a namespaced, executable tool", async () => {
    const client = fakeClient();
    const { tools, degradedReason } = await mcpToolsForModel("cto_agent", { GITHUB_MCP_TOKEN: "t" }, () => client);
    expect(degradedReason).toBeNull();
    expect(Object.keys(tools)).toEqual(["github-mcp__list_issues"]);
    const out = await (tools["github-mcp__list_issues"] as any).execute({ a: 1 }, {});
    expect(out).toBe("3 issues");
    expect(client.callTool).toHaveBeenCalledWith("list_issues", { a: 1 });
  });

  it("returns no tools and a reason when the token is missing", async () => {
    const { tools, degradedReason } = await safeMcpTools("cto_agent", {});
    expect(tools).toEqual({});
    expect(degradedReason).toContain("GITHUB_MCP_TOKEN");
  });

  it("gives other agents nothing", async () => {
    const { tools } = await safeMcpTools("cfo_agent", { GITHUB_MCP_TOKEN: "t" });
    expect(tools).toEqual({});
  });

  it("caches the list but not the call", async () => {
    const client = fakeClient();
    const env = { GITHUB_MCP_TOKEN: "t" };
    await mcpToolsForModel("cto_agent", env, () => client);
    await mcpToolsForModel("cto_agent", env, () => client);
    expect(client.listTools).toHaveBeenCalledTimes(1);
  });
});

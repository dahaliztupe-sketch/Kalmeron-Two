/**
 * Who may reach the GitHub server, and whether the grant reaches the model.
 *
 * Two different failures are covered here. The first is scope: a server wired
 * for one agent must not quietly become available to the whole company, and a
 * server scoped to a department must actually reach every agent in it. The
 * second is the honesty rule: an agent may only claim a tool it really uses, so
 * each scoped agent's own source has to fetch the tools and pass them to the
 * model call. A name in a config with no code behind it is a claim, not a tool.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { mcpToolsForModel, clearMcpToolCache } from "@/src/lib/mcp/ai-sdk";
import { MCP_CANDIDATES } from "@/src/lib/integrations/catalog";
import type { McpClient } from "@/src/lib/mcp/client";

const GITHUB_AGENTS = ["cto_agent", "devops_engineer", "qa_manager"];

const SOURCE_OF: Record<string, string> = {
  cto_agent: path.join("src", "ai", "agents", "cto", "agent.ts"),
  devops_engineer: path.join("src", "ai", "agents", "devops-engineer", "agent.ts"),
  qa_manager: path.join("src", "ai", "agents", "qa-manager", "agent.ts"),
};

function fakeClient(): McpClient {
  return {
    listTools: vi.fn(async () => [
      { name: "list_issues", description: "List issues", inputSchema: { type: "object", properties: {} } },
      { name: "create_issue", description: "Create issue", inputSchema: { type: "object", properties: {} } },
    ]),
    callTool: vi.fn(async () => ({ text: "ok", isError: false, content: [] })),
  } as unknown as McpClient;
}

describe("GitHub MCP scoping", () => {
  beforeEach(() => clearMcpToolCache());

  it("is listed against the technical department in the catalog", () => {
    const github = MCP_CANDIDATES.find((c) => c.id === "github-mcp");
    expect(github?.agents).toEqual(GITHUB_AGENTS);
  });

  it.each(GITHUB_AGENTS)("offers %s read tools only", async (agent) => {
    const { tools, degradedReason } = await mcpToolsForModel(agent, { GITHUB_MCP_TOKEN: "t" }, () => fakeClient());
    expect(degradedReason).toBeNull();
    // create_issue is filtered out by READ_ONLY_TOOL, so the write tool is
    // never even offered to the model.
    expect(Object.keys(tools)).toEqual(["github-mcp__list_issues"]);
  });

  it("still gives an unrelated agent nothing", async () => {
    for (const agent of ["cfo_agent", "budget_analyst", "content_creator"]) {
      const { tools } = await mcpToolsForModel(agent, { GITHUB_MCP_TOKEN: "t" }, () => fakeClient());
      expect(tools, agent).toEqual({});
    }
  });

  it.each(GITHUB_AGENTS)("has code in %s that actually passes the tools to the model", (agent) => {
    const source = readFileSync(SOURCE_OF[agent]!, "utf8");
    expect(source).toContain(`safeMcpTools('${agent}')`);
    expect(source).toContain("mcpToolNote(tools)");
    expect(source).toContain("tools, stopWhen");
  });
});

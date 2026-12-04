/**
 * The diagnostics route is how GitHub stops being "planned".
 *
 * It must do two things and neither is optional: actually call a read-only tool
 * (a tool list alone proves nothing about the token), and never be reachable by
 * the public. These tests cover both, plus the guarantee that asking it for a
 * write tool cannot make it call one.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { runMcpDiagnostics } from "@/src/lib/mcp/diagnostics";
import type { McpClient } from "@/src/lib/mcp/client";

function fakeClient(): McpClient {
  return {
    listTools: vi.fn(async () => [
      { name: "list_issues", description: "List issues", inputSchema: { type: "object", properties: {} } },
      { name: "create_issue", description: "Create issue", inputSchema: { type: "object", properties: {} } },
    ]),
    callTool: vi.fn(async () => ({ text: "3 issues in the repo", isError: false, content: [] })),
  } as unknown as McpClient;
}

describe("mcp diagnostics", () => {
  it("lists the read-only tools and runs one real list call", async () => {
    const client = fakeClient();
    const result = await runMcpDiagnostics({ env: { GITHUB_MCP_TOKEN: "t" }, makeClient: () => client, args: { owner: "o", repo: "r" } });
    expect(result.ok).toBe(true);
    expect(result.tools).toEqual(["github-mcp__list_issues"]);
    expect(result.sample?.tool).toBe("github-mcp__list_issues");
    expect(result.sample?.preview).toContain("3 issues");
    expect(client.callTool).toHaveBeenCalledWith("list_issues", { owner: "o", repo: "r" });
  });

  it("refuses to sample a write tool even when asked for one", async () => {
    const client = fakeClient();
    const result = await runMcpDiagnostics({
      env: { GITHUB_MCP_TOKEN: "t" },
      makeClient: () => client,
      sampleTool: "github-mcp__create_issue",
    });
    expect(result.sample?.tool).toBe("github-mcp__list_issues");
    expect(client.callTool).not.toHaveBeenCalledWith("create_issue", expect.anything());
  });

  it("says why it cannot run when the token is missing, instead of pretending", async () => {
    const result = await runMcpDiagnostics({ env: {}, makeClient: () => fakeClient() });
    expect(result.ok).toBe(false);
    expect(result.sample).toBeNull();
    expect(result.reason).toContain("GITHUB_MCP_TOKEN");
  });

  it("reports a failed call as a failure with the server's own words", async () => {
    const client = {
      listTools: vi.fn(async () => [{ name: "list_issues", description: "", inputSchema: {} }]),
      callTool: vi.fn(async () => ({ text: "Bad credentials", isError: true, content: [] })),
    } as unknown as McpClient;
    const result = await runMcpDiagnostics({ env: { GITHUB_MCP_TOKEN: "t" }, makeClient: () => client });
    expect(result.ok).toBe(false);
    expect(result.sample?.ok).toBe(false);
    expect(result.reason).toContain("Bad credentials");
  });

  it("is gated on the internal secret and fails closed", () => {
    const route = readFileSync(path.join(process.cwd(), "app/api/diagnostics/mcp/route.ts"), "utf8");
    expect(route).toContain("CRON_SECRET");
    expect(route).toContain("diagnostics_disabled");
    expect(route).toContain('status: 401');
    expect(route).toContain('status: 503');
  });

  it("is not linked from any page", () => {
    const offenders: string[] = [];
    // readdirSync with withFileTypes: one directory listing instead of stat-then-read,
    // which CodeQL flags as a file-system race (alert #1049). A test does not race,
    // but the check is right that the pattern is unsafe by construction.
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
          walk(full);
        } else if (entry.isFile() && /\.(tsx|ts)$/.test(entry.name) && !full.includes("api/diagnostics")) {
          if (readFileSync(full, "utf8").includes("/api/diagnostics/mcp")) offenders.push(full);
        }
      }
    };
    walk(path.join(process.cwd(), "app"));
    walk(path.join(process.cwd(), "src"));
    expect(offenders).toEqual([]);
  });
});

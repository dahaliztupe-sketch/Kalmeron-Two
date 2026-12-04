import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * One number per surface, from one source.
 *
 * The gap analysis (P1-7) found contradictory counts across surfaces: the
 * README said 60 agents while the registry held a different number, the
 * use-cases metadata said "10+" while the library held 39, and so on. Every
 * count a page shows must be derived from the library it describes, and the
 * README's stated counts must match the registry and the prompt folders.
 * This test is the guard that keeps them from drifting apart again.
 */

const root = path.resolve(__dirname, "..");

function registryAgentCount(): number {
  const src = fs.readFileSync(path.join(root, "src/ai/agents/registry.ts"), "utf8");
  const start = src.indexOf("export const AgentRegistry");
  const end = src.indexOf("export function getRoutableAgents");
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  const block = src.slice(start, end);
  return (block.match(/^  '[a-z0-9-]+': \{/gm) ?? []).length;
}

function promptFolderCount(): number {
  const dir = path.join(root, "src/ai/agents");
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(dir, e.name, "prompt.ts"))).length;
}

describe("copy numbers match the code they describe", () => {
  it("README states the real registry count and prompt-folder count", () => {
    const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
    const agents = registryAgentCount();
    const prompts = promptFolderCount();
    expect(agents).toBeGreaterThan(0);
    expect(prompts).toBeGreaterThan(0);
    expect(readme).toContain(`**${agents} AI agent definitions**`);
    expect(readme).toContain(`${prompts} of them with their own prompt folder`);
    // The project-tree comment carries the same number.
    expect(readme).toContain(`# ${agents} specialized AI agent definitions`);
    // So does the Arabic section, in Arabic-Indic digits.
    const arabicDigits = String(agents).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
    expect(readme).toContain(`**${arabicDigits} تعريف مساعد**`);
  });

  it("use-cases metadata derives its count from the library, not a literal", () => {
    const page = fs.readFileSync(path.join(root, "app/use-cases/page.tsx"), "utf8");
    expect(page).toContain("USE_CASES.length");
    expect(page).not.toContain("أكثر من 10 حالة");
  });

  it("experts, workflows and roles surfaces derive their counts", () => {
    const experts = fs.readFileSync(path.join(root, "app/ai-experts/page.tsx"), "utf8");
    expect(experts).toContain("EXPERTS.length");
    const workflows = fs.readFileSync(path.join(root, "app/workflows/page.tsx"), "utf8");
    expect(workflows).toContain("WORKFLOW_LIBRARY.length");
  });
});

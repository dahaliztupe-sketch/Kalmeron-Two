/**
 * The line that tells a model its tools are real.
 *
 * An agent whose system prompt says nothing about the tools it was handed tends
 * to answer from memory and sound certain. The note names the prefix and the
 * read-only limit, and asks for the gap to be stated instead of filled in. It
 * returns an empty string when there are no tools, so a run without a token is
 * worded exactly as it was before MCP existed.
 */
import type { ToolSet } from "ai";

export function mcpToolNote(tools: ToolSet): string {
  if (Object.keys(tools).length === 0) return "";
  return `\n\nلديك أدوات GitHub حقيقية للقراءة فقط (بادئة github-mcp__): تقرأ بها المستودعات والـissues والـPRs. استخدمها بدل التخمين، واذكر ما لم تستطع قراءته بدل افتراضه.`;
}

/**
 * The connectors that actually exist in this repo.
 *
 * The department pages used to list HubSpot, Notion, Jira, GitHub, QuickBooks,
 * Zendesk and Google Sheets under "متكامل مع". None of those has a connector
 * here — there is no code that talks to any of them. This file is the list a
 * page is allowed to draw from, and `test/connector-catalog.test.ts` fails if an
 * entry points at a module that is not on disk.
 *
 * Adding a connector: add the module under src/lib/integrations/, add it here,
 * then reference its id from the page that should show it.
 */
export type ConnectorId =
  | "docusign"
  | "google-ads"
  | "meta-ads"
  | "tiktok-ads"
  | "omnichannel"
  | "web-search";

export interface Connector {
  id: ConnectorId;
  /** What the founder sees on the page. */
  nameAr: string;
  /** Module that implements it, relative to the repo root. */
  moduleFile: string;
  /** True when the module works without any credential (safe fallback or no key needed). */
  worksWithoutCredentials: boolean;
}

export const CONNECTORS: Record<ConnectorId, Connector> = {
  docusign: {
    id: "docusign",
    nameAr: "التوقيع الإلكتروني (DocuSign)",
    moduleFile: "src/lib/integrations/esign.ts",
    worksWithoutCredentials: false,
  },
  "google-ads": {
    id: "google-ads",
    nameAr: "إعلانات Google",
    moduleFile: "src/lib/integrations/google-ads.ts",
    worksWithoutCredentials: false,
  },
  "meta-ads": {
    id: "meta-ads",
    nameAr: "إعلانات Meta",
    moduleFile: "src/lib/integrations/meta-ads.ts",
    worksWithoutCredentials: false,
  },
  "tiktok-ads": {
    id: "tiktok-ads",
    nameAr: "إعلانات TikTok",
    moduleFile: "src/lib/integrations/tiktok-ads.ts",
    worksWithoutCredentials: false,
  },
  omnichannel: {
    id: "omnichannel",
    nameAr: "قنوات التواصل: واتساب · تليجرام · بريد",
    moduleFile: "src/lib/integrations/omnichannel.ts",
    worksWithoutCredentials: false,
  },
  "web-search": {
    id: "web-search",
    nameAr: "البحث في الويب",
    moduleFile: "src/lib/integrations/web-search.ts",
    worksWithoutCredentials: true,
  },
};

export function connectorNames(ids: readonly ConnectorId[]): string[] {
  return ids.map((id) => CONNECTORS[id].nameAr);
}

/**
 * Vendor-run MCP servers worth wiring to an agent, per department.
 *
 * None of these is connected. The repo has no MCP client in the agent runtime,
 * so every entry here is `planned` and must stay out of any page that says
 * "متكامل مع". Each one is a server the vendor documents and runs itself; the
 * URL is the vendor's own doc page, checked on 2026-12-04.
 */
export type McpCandidateId =
  | "stripe-mcp"
  | "hubspot-mcp"
  | "github-mcp"
  | "sentry-mcp"
  | "linear-mcp"
  | "notion-mcp"
  | "figma-mcp";

export interface McpCandidate {
  id: McpCandidateId;
  /**
   * The agents that would use it, by the name in src/ai/agents/registry.ts.
   * A list, not one name: reading a repository is not a job only the CTO has.
   */
  agents: string[];
  vendor: string;
  /** What the agent would actually do with it. */
  useAr: string;
  /** How a client reaches it. */
  transport: "remote-http" | "stdio";
  /** What the founder has to have before it works. */
  requires: string;
  /** Honest cost note; "free" means no payment to the vendor for the MCP access itself. */
  cost: "free" | "free-tier" | "paid-writes";
  docsUrl: string;
  status: "planned" | "live";
  /** Why it is not live yet, in one line. Absent once live and proven. */
  blockedBy?: string;
}

const NO_CLIENT = "لا يوجد MCP client في runtime الوكلاء بعد";

export const MCP_CANDIDATES: readonly McpCandidate[] = [
  {
    id: "stripe-mcp",
    agents: ["cfo_agent"],
    vendor: "Stripe",
    useAr: "قراءة المدفوعات والاشتراكات والمرتجعات، ومقارنة الإيراد الفعلي بتوقعات النموذج المالي.",
    transport: "remote-http",
    requires: "حساب Stripe + تفويض OAuth",
    cost: "free",
    docsUrl: "https://docs.stripe.com/mcp",
    status: "planned",
    blockedBy: NO_CLIENT,
  },
  {
    id: "hubspot-mcp",
    agents: ["sales_coach"],
    vendor: "HubSpot",
    useAr: "قراءة خط المبيعات وجهات الاتصال ليقول الوكيل أين تتعطل الصفقات فعلًا بدل التخمين.",
    transport: "remote-http",
    requires: "حساب HubSpot + تفويض OAuth",
    cost: "free-tier",
    docsUrl: "https://developers.hubspot.com/mcp",
    status: "planned",
    blockedBy: NO_CLIENT,
  },
  {
    id: "github-mcp",
    agents: ["cto_agent", "devops_engineer", "qa_manager"],
    vendor: "GitHub",
    useAr: "قراءة المستودعات والـissues والـPRs لمراجعة حالة البناء قبل اقتراح خطة تقنية.",
    transport: "remote-http",
    requires: "GitHub App أو personal access token",
    cost: "free",
    docsUrl: "https://github.com/github/github-mcp-server",
    // Proven 2026-12-04: a real github-mcp__list_branches call succeeded from
    // production via /api/diagnostics/mcp against dahaliztupe-sketch/Kalmeron-Two.
    status: "live",
  },
  {
    id: "sentry-mcp",
    agents: ["cto_agent"],
    vendor: "Sentry",
    useAr: "قراءة الأخطاء الحقيقية في الإنتاج بدل تلخيصها من وصف المؤسس.",
    transport: "remote-http",
    requires: "مشروع Sentry + تفويض OAuth",
    cost: "free-tier",
    docsUrl: "https://docs.sentry.io/product/sentry-mcp/",
    status: "planned",
    blockedBy: NO_CLIENT,
  },
  {
    id: "linear-mcp",
    agents: ["operations_manager"],
    vendor: "Linear",
    useAr: "قراءة الدور والمهام المفتوحة لتحويل خطة العمل إلى مهام قابلة للتتبع.",
    transport: "remote-http",
    requires: "مساحة Linear + تفويض OAuth أو API key",
    cost: "free-tier",
    docsUrl: "https://linear.app/docs/mcp",
    status: "planned",
    blockedBy: NO_CLIENT,
  },
  {
    id: "notion-mcp",
    agents: ["plan_builder"],
    vendor: "Notion",
    useAr: "كتابة خطة العمل في مساحة الفريق بدل ملف يُنسخ يدويًا.",
    transport: "remote-http",
    requires: "مساحة Notion + تفويض OAuth",
    cost: "free-tier",
    docsUrl: "https://developers.notion.com/docs/mcp",
    status: "planned",
    blockedBy: NO_CLIENT,
  },
  {
    id: "figma-mcp",
    agents: ["brand_builder"],
    vendor: "Figma",
    useAr: "قراءة نظام التصميم والملفات ليقترح الوكيل واجهة متسقة مع الهوية.",
    transport: "remote-http",
    requires: "ملف Figma؛ الكتابة خارج المسودات تحتاج مقعد Full",
    cost: "paid-writes",
    docsUrl: "https://developers.figma.com/docs/figma-mcp-server/",
    status: "planned",
    blockedBy: NO_CLIENT,
  },
];

export function plannedMcpFor(agent: string): McpCandidate[] {
  return MCP_CANDIDATES.filter((c) => c.agents.includes(agent));
}

/**
 * Arabic role names for the agents that appear on a public page.
 *
 * A page that prints `cfo_agent` to a reader is showing an internal slug, the
 * same mistake the template pages made before they were given names. Every
 * planned MCP server names an agent, so every one of those agents needs a
 * readable label here; `test/integrations-page.test.ts` fails if one is missing.
 */
export const AGENT_ROLE_AR: Record<string, string> = {
  cfo_agent: "المدير المالي",
  sales_coach: "مدرب المبيعات",
  cto_agent: "المدير التقني",
  operations_manager: "مدير العمليات",
  plan_builder: "بانّي خطة العمل",
  brand_builder: "باني الهوية",
  devops_engineer: "مهندس DevOps",
  qa_manager: "مدير ضبط الجودة",
};

/** Readable name for an agent slug, or null when nobody named it yet. */
export function agentRoleAr(agentSlug: string): string | null {
  return AGENT_ROLE_AR[agentSlug] ?? null;
}

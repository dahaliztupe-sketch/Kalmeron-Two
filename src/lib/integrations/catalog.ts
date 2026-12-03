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

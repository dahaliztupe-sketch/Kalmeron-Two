import { SITE_URL } from "@/src/lib/site";

/**
 * Structured data for the free, no-signup calculators.
 * These pages exist to be found by search: a WebApplication node tells Google
 * the page is a free tool, not a landing page, and the breadcrumb keeps the
 * result path readable in Arabic.
 */
export interface FreeToolSchemaInput {
  /** Arabic name of the tool, as shown on the page. */
  name: string;
  /** One-sentence Arabic description. */
  description: string;
  /** Site-relative path, e.g. "/free-tools/cash-runway". */
  path: string;
}

export function freeToolSchema({ name, description, path }: FreeToolSchemaInput) {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name,
    description,
    url: `${SITE_URL}${path}`,
    applicationCategory: "FinanceApplication",
    operatingSystem: "Web",
    inLanguage: "ar",
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "EGP",
    },
    publisher: {
      "@type": "Organization",
      name: "Kalmeron AI",
      url: SITE_URL,
    },
  };
}

export function freeToolsBreadcrumbs(
  trail: { name: string; path?: string }[],
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((crumb, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: crumb.name,
      ...(crumb.path ? { item: `${SITE_URL}${crumb.path}` } : {}),
    })),
  };
}

/**
 * Single source of truth for the product's name, logo and wording.
 * The name and logo are going to change: edit this file (and replace the logo
 * files under public/brand) instead of searching the code base.
 * Wired so far: root metadata and structured data (app/layout.tsx), the
 * social card route (app/api/og/route.tsx) and the logo alt text. Other
 * pages still hard-code the name and are migrated in later steps.
 */
export const BRAND = {
  /** Latin name */
  name: "Kalmeron",
  /** Arabic name */
  nameAr: "كلميرون",
  /** Legal-ish / organisation display name */
  orgName: "Kalmeron AI",
  /** Short Arabic descriptor shown in titles */
  taglineAr: "تحقق من فكرتك وجهّز مسوداتها الأولى (تجريبي)",
  /** Logo files, relative to /public */
  logo: {
    full: "/brand/kalmeron-logo.png",
    mark: "/brand/logo-mark.png",
    markTransparent: "/brand/logo-mark-transparent.png",
  },
} as const;

export const BRAND_FULL_AR = `${BRAND.nameAr} ${BRAND.name}`;

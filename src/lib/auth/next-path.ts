/**
 * Post-auth redirect target helper.
 *
 * The site entry points (hero idea input, protected-page bounces in proxy.ts)
 * carry a `next` query param so users land back where they intended after
 * signing in. These helpers read and validate that param client-side.
 *
 * Validation: internal absolute paths only. Protocol-relative URLs
 * (//evil.com) and auth-page loops (/auth/*) are rejected.
 */
const SAFE_ORIGIN = "https://kalmeron.invalid";

export function isSafeNextPath(next: string | null | undefined): next is string {
  if (typeof next !== "string" || !next.startsWith("/")) return false;
  // `//evil.com` مرفوض نصياً، لكن المتصفح يعامل `\\` كـ`/` ويحذف Tab وNewline
  // من أي مكان في العنوان، فـ`/\evil.com` و`/\t/evil.com` يصيران `//evil.com`
  // بعد التطبيع. لذلك يُحلَّل المسار بقواعد URL نفسها لا بقواعد النص.
  let parsed: URL;
  try {
    parsed = new URL(next, SAFE_ORIGIN);
  } catch {
    return false;
  }
  if (parsed.origin !== SAFE_ORIGIN) return false;
  if (!parsed.pathname.startsWith("/") || parsed.pathname.startsWith("//")) return false;
  if (parsed.pathname === "/auth" || parsed.pathname.startsWith("/auth/")) return false;
  return true;
}

/** Read the validated `next` param from the current URL (client-only; null on SSR). */
export function readSafeNextPath(): string | null {
  if (typeof window === "undefined") return null;
  const next = new URLSearchParams(window.location.search).get("next");
  return isSafeNextPath(next) ? next : null;
}

/** Append a validated `next` param to a path (used for login <-> signup cross-links). */
export function withNextParam(path: string, next: string | null): string {
  return next ? `${path}?next=${encodeURIComponent(next)}` : path;
}

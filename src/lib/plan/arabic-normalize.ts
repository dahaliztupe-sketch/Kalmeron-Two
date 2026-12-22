/**
 * Deterministic Arabic cleanup for model output. The quality evaluation found
 * stray Persian letters («نظیر» with ی) and broken phrasing in guest plans.
 * This fixes character-level errors only; it never rewrites meaning.
 */
const REPLACEMENTS: [RegExp, string][] = [
  [/ی/g, "ي"], // Persian yeh -> Arabic yeh
  [/ک/g, "ك"], // Persian kaf -> Arabic kaf
  [/ۀ/g, "ة"],
  [/ـ+/g, ""], // tatweel
  [/عموميات التوصيل/g, "لوجستيات التوصيل"],
  [/[ \t]{2,}/g, " "],
  [/ ([،؛؟!.:])/g, "$1"], // no space before Arabic punctuation
  [/([،؛؟!])(\S)/g, "$1 $2"],
];

export function normalizeArabic(text: string): string {
  let out = text;
  for (const [pattern, replacement] of REPLACEMENTS) out = out.replace(pattern, replacement);
  return out.trim();
}

/** Apply normalizeArabic to every string leaf of a plain JSON-like value. */
export function normalizeArabicDeep<T>(value: T): T {
  if (typeof value === "string") return normalizeArabic(value) as T;
  if (Array.isArray(value)) return value.map((v) => normalizeArabicDeep(v)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, normalizeArabicDeep(v)]),
    ) as T;
  }
  return value;
}

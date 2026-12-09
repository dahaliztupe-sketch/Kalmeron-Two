/**
 * How a `SKILL.md` becomes the few lines an agent's system prompt carries.
 *
 * Pure functions, no filesystem: the build step (`scripts/compile-skills.ts`)
 * and the runtime loader both go through here, so the artifact that ships and
 * the text a reader sees can never be parsed two different ways.
 */
export interface ParsedSkill {
  /** اسم المهارة من frontmatter — قصير ومُعرَّف. */
  name: string;
  /** الوصف الكامل من frontmatter — يخبر النموذج متى يستخدم المهارة. */
  description: string;
  /** ملخّص الجسم الأوّل (أوّل قسم بعد العنوان) — اختياريّ. */
  summary: string;
}

/** سقف عدد الأحرف لكلّ مهارة محقونة (لتجنّب تضخّم الـ prompt). */
export const MAX_CHARS_PER_SKILL = 600;

/** يستخرج YAML frontmatter البسيط (قيم نصّيّة فقط) بدون تبعيّة. */
export function parseFrontmatter(raw: string): Record<string, string> {
  const m = raw.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n/);
  if (!m) return {};
  const out: Record<string, string> = {};
  const body = m[1] as string;
  // مفاتيح من المستوى الأوّل فقط (نتجاهل nested metadata بأمان).
  const lines = body.split(/\r?\n/);
  for (const line of lines) {
    // نتخطّى الأسطر المُسنّدة (nested) والتعليقات والفراغات.
    if (!line || /^\s/.test(line) || line.startsWith('#')) continue;
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    // إزالة علامات الاقتباس المحيطة.
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key) out[key] = val;
  }
  return out;
}

/** يستخرج أوّل فقرة مفيدة من جسم الـ markdown بعد frontmatter. */
export function extractSummary(body: string): string {
  // نُسقط frontmatter إذا وُجد.
  const noFm = body.replace(/^---\s*\r?\n[\s\S]*?\r?\n---\s*\r?\n/, '');
  // نأخذ أوّل ~600 حرف بعد تنظيف العناوين البارزة.
  const cleaned = noFm
    .replace(/^#{1,6}\s+.+$/gm, (h) => h.replace(/^#+\s+/, '')) // إبقاء عنوان واحد
    .replace(/```[\s\S]*?```/g, '') // إزالة كتل الكود
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned.slice(0, MAX_CHARS_PER_SKILL);
}

/**
 * A skill with no `description` is not worth injecting: the model gets a name
 * and nothing that tells it when to use it. Both the build and the old runtime
 * loader treat that as "no skill", so the answer is `null` and the caller
 * decides whether that is a warning (build) or silence (runtime).
 */
export function parseSkill(relPath: string, raw: string): ParsedSkill | null {
  const fm = parseFrontmatter(raw);
  const name = fm.name || relPath.split('/').slice(-2, -1)[0] || relPath;
  const description = fm.description || '';
  if (!description) return null;
  return { name, description, summary: extractSummary(raw) };
}

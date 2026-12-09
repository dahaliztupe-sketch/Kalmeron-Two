/**
 * Runtime Agent-Skills Loader
 * ----------------------------
 * يقرأ المهارات المُسجّلة لكلّ وكيل ويُنسّقها كنصّ جاهز للحقن في system prompt.
 * يعمل بالتزامن مع `instrumentAgent` ودورة التعلّم الذاتيّ (LearnedSkill) —
 * هذه هي المهارات "البذريّة" (Bootstrap) التي تأتي مع المنصّة، بينما
 * LearnedSkill تتراكم عبر الاستخدام.
 *
 * - لا يقرأ من القرص إطلاقاً. المهارات تأتي من `compiled-skills.generated.ts`،
 *   وهو ملف يُبنى وقت البناء من `.agents/skills/**\/SKILL.md`. السبب: `next.config.ts`
 *   يستبعد `.agents/**` من تتبّع ملفات المخرجات، فقراءة الملفّ وقت الطلب كانت
 *   تُرجع لا شيء على Vercel فيصل كلّ وكيل إلى system prompt بلا مهارات، بلا
 *   خطأ في السجل. راجع `scripts/compile-skills.ts`.
 * - يُخزّن النتائج المنسّقة في الذاكرة بعد أوّل قراءة.
 * - يُحدّد سقفاً للمحتوى (~600 char/skill) للحفاظ على حجم الـ prompt، وهو السقف
 *   نفسه الذي يقطعه وقت البناء.
 */
import { COMPILED_SKILLS } from './compiled-skills.generated';
import { getRegisteredSkillPaths } from './registry';
import type { ParsedSkill } from './parse-skill';

export type { ParsedSkill } from './parse-skill';

const PARSE_CACHE = new Map<string, ParsedSkill | null>();
const FORMATTED_CACHE = new Map<string, string>();

/**
 * يقرأ المهارة المُجمَّعة ويُنتج التمثيل المُحلَّل (مع ذاكرة مؤقّتة).
 *
 * A path that is not in the artifact is not an error at runtime: the build step
 * refuses to emit an artifact with a missing skill, so reaching this with a
 * missing path means the caller asked for an unregistered one.
 */
function readSkill(relPath: string): ParsedSkill | null {
  const cached = PARSE_CACHE.get(relPath);
  if (cached !== undefined) return cached;
  const raw = COMPILED_SKILLS[relPath];
  if (!raw) {
    PARSE_CACHE.set(relPath, null);
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as ParsedSkill;
    if (!parsed.description) {
      PARSE_CACHE.set(relPath, null);
      return null;
    }
    PARSE_CACHE.set(relPath, parsed);
    return parsed;
  } catch {
    PARSE_CACHE.set(relPath, null);
    return null;
  }
}

/**
 * يُرجع نصّاً عربيّاً منسّقاً يُلخّص المهارات البذريّة لوكيل معيّن،
 * أو سلسلة فارغة إذا لم تكن هناك مهارات مُسجّلة (أو لم يُعثر عليها).
 *
 * يُحقن في system prompt تلقائيّاً عبر `instrumentAgent`.
 */
export function getBootstrapSkillsAddon(agentName: string): string {
  const cached = FORMATTED_CACHE.get(agentName);
  if (cached !== undefined) return cached;
  const paths = getRegisteredSkillPaths(agentName);
  if (paths.length === 0) {
    FORMATTED_CACHE.set(agentName, '');
    return '';
  }
  const parsed = paths.map(readSkill).filter((s): s is ParsedSkill => !!s);
  if (parsed.length === 0) {
    FORMATTED_CACHE.set(agentName, '');
    return '';
  }
  const lines: string[] = [
    '──────────────  مهارات الخبرة المُتاحة لك  ──────────────',
    'تمتلك المهارات التاليّة كخلفيّة معرفيّة. استخدم الإطار الأنسب منها',
    'بصمت — لا تذكر أسماء المهارات للمستخدم، فقط طبّق فكرها في إجابتك.',
    '',
  ];
  for (const s of parsed) {
    lines.push(`• ${s.name} — ${s.description}`);
    if (s.summary) {
      lines.push(`  مرجع موجز: ${s.summary.replace(/\n+/g, ' ').slice(0, 280)}`);
    }
  }
  lines.push('────────────────────────────────────────────────────────');
  const text = lines.join('\n');
  FORMATTED_CACHE.set(agentName, text);
  return text;
}

/** يفرغ الذاكرة المؤقّتة — مفيد للاختبار أو لإعادة تحميل ساخن. */
export function clearSkillsCache(): void {
  PARSE_CACHE.clear();
  FORMATTED_CACHE.clear();
}

/** يُرجع قائمة المهارات المُسجّلة لكلّ الوكلاء (للتشخيص/اللوحة). */
export function listLoadedSkillsForAgent(agentName: string): ParsedSkill[] {
  const paths = getRegisteredSkillPaths(agentName);
  return paths.map(readSkill).filter((s): s is ParsedSkill => !!s);
}

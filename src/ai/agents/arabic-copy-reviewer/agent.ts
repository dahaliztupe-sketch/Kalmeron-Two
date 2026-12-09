/**
 * Arabic Copy Reviewer — مراجع الصياغة العربية
 *
 * The deterministic half (`scanCopy`) finds what a careful editor sees on a
 * first pass: mixed dialect, claims nobody can prove, wall-of-text sentences,
 * mixed digit styles. The model writes the judgement on top. Keeping the scan
 * in code means the same copy gets the same findings twice, and a test can pin
 * them; a prompt alone would drift.
 */

import { MODELS } from '@/src/lib/gemini';
import { instrumentAgent } from '@/src/lib/observability/agent-instrumentation';
import { getCurrentLearnedSkillsAddon } from '@/src/lib/learning/context';
import { ARABIC_COPY_REVIEWER_PROMPT } from './prompt';
import { governedFor } from '@/src/lib/llm/governed';

const gov = governedFor('arabic-copy-reviewer');

export interface CopyFinding {
  code: string;
  severity: 'high' | 'medium' | 'low';
  excerpt: string;
  note: string;
}

const EGYPTIAN_MARKERS = ['عشان', 'كده', 'دلوقتي', 'بتاع', 'مش', 'إيه', 'ازاي', 'فين', 'لسه', 'حاجة', 'أوي', 'خليك', 'يعني'];
const MSA_MARKERS = ['يجب', 'يمكنك', 'الذي', 'التي', 'حيث', 'بالإضافة', 'كذلك', 'لذلك', 'إنّ', 'سوف', 'نحن نقدم'];

/** Words that promise something the founder has to be able to prove. */
const CLAIM_WORDS = ['الأفضل', 'الأول', 'رقم 1', 'رقم واحد', 'مضمون', 'مجاناً', 'مجانا', '100%', 'أرخص', 'الأسرع', 'معتمد', 'الأقوى'];

const ARABIC_INDIC = /[٠-٩]/;
const WESTERN_DIGIT = /[0-9]/;
const LATIN = /[A-Za-z]/;
const ARABIC_LETTER = /[\u0621-\u064A]/;

export function scanCopy(text: string, opts: { maxWordsPerSentence?: number } = {}): CopyFinding[] {
  const findings: CopyFinding[] = [];
  const maxWords = opts.maxWordsPerSentence ?? 25;

  const hasEgyptian = EGYPTIAN_MARKERS.filter((w) => text.includes(w));
  const hasMsa = MSA_MARKERS.filter((w) => text.includes(w));
  if (hasEgyptian.length > 0 && hasMsa.length > 0) {
    findings.push({
      code: 'mixed-dialect',
      severity: 'high',
      excerpt: [...hasEgyptian.slice(0, 2), ...hasMsa.slice(0, 2)].join(' · '),
      note: 'فصحى وعامية في نفس النص: اختر لهجة واحدة والتزم بها.',
    });
  }

  for (const claim of CLAIM_WORDS) {
    if (text.includes(claim)) {
      findings.push({
        code: 'claim-needs-evidence',
        severity: 'high',
        excerpt: claim,
        note: 'ادعاء يحتاج دليلًا أو حذفًا. لا يُترك لأنه يبدو مقنعًا.',
      });
    }
  }

  const sentences = text.split(/[.!؟\n]+/).map((s) => s.trim()).filter(Boolean);
  for (const sentence of sentences) {
    const words = sentence.split(/\s+/).filter(Boolean).length;
    if (words > maxWords) {
      findings.push({
        code: 'long-sentence',
        severity: 'medium',
        excerpt: sentence.slice(0, 60),
        note: `جملة من ${words} كلمة. قسّمها.`,
      });
    }
  }

  if ((text.match(/[!]/g) ?? []).length > 2) {
    findings.push({ code: 'too-many-exclamations', severity: 'low', excerpt: '!', note: 'أكثر من علامتي تعجّب: تخفّف المصداقية.' });
  }
  if (/[!؟]{2,}|\.{3,}/.test(text)) {
    findings.push({ code: 'repeated-punctuation', severity: 'low', excerpt: (text.match(/[!؟]{2,}|\.{3,}/) ?? [''])[0], note: 'ترقيم متكرّر.' });
  }
  if (ARABIC_INDIC.test(text) && WESTERN_DIGIT.test(text)) {
    findings.push({ code: 'digit-style-mixed', severity: 'medium', excerpt: '٠١٢ / 012', note: 'أرقام عربية وهندية في نفس النص: وحّد النمط.' });
  }
  if (LATIN.test(text) && ARABIC_LETTER.test(text)) {
    findings.push({ code: 'latin-and-arabic-mix', severity: 'low', excerpt: (text.match(/[A-Za-z][A-Za-z\s]*/) ?? [''])[0].trim(), note: 'لاتيني داخل العربي: مقبول لأسماء العلامات، مزعج إن كان جملة.' });
  }

  return findings;
}

export interface CopyReviewInput {
  copy: string;
  /** 'auto' lets the reviewer name the dominant dialect instead of assuming one. */
  dialect?: 'msa' | 'egyptian' | 'auto';
  channel?: string;
  audience?: string;
}

export async function arabicCopyReviewerAction(input: CopyReviewInput): Promise<string> {
  return instrumentAgent(
    'arabic_copy_reviewer',
    async () => {
      const learnedAddon = getCurrentLearnedSkillsAddon();
      const base = ARABIC_COPY_REVIEWER_PROMPT;
      const system = learnedAddon ? `${base}\n\n${learnedAddon}` : base;

      const findings = scanCopy(input.copy);
      const findingLines = findings.length
        ? findings.map((f) => `- [${f.severity}] ${f.code}: "${f.excerpt}" — ${f.note}`).join('\n')
        : '- لا شيء في الفحص الآلي.';

      const prompt = `القناة: ${input.channel || 'غير محددة'}
الجمهور: ${input.audience || 'غير محدد'}
اللهجة المطلوبة: ${input.dialect && input.dialect !== 'auto' ? input.dialect : 'غير محددة — استنتج السائدة من النص واذكرها'}

النص:
"""
${input.copy.slice(0, 4000)}
"""

نتائج الفحص الآلي (لا تعيدها حرفيًا، اشرح أثرها):
${findingLines}

اكتب: الحكم في سطر، الملاحظات مرتّبة بالأهمية (المقتطف / المشكلة / التعديل)، ثم فقرة معدّلة واحدة توضّح الاتجاه.`;

      const { text } = await gov.generateText({ model: MODELS.FLASH, system, prompt });
      return text;
    },
    { model: 'gemini-flash', input: { dialect: input.dialect, channel: input.channel }, toolsUsed: ['copy.scan'] },
  );
}

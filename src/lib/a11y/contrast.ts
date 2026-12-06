/**
 * تباين النص: حساب واحد يستخدمه كل فحص، لا تقدير بالعين.
 *
 * الشكوى كانت «نصوص رمادية بالكاد تُقرأ»: تسميات شريط التنقل السفلي عند
 * 1.96:1 وأيقوناته عند 2.21:1، ونصوص في لوحة القيادة بين 2.39:1 و4.23:1،
 * والحد المقروء هو 4.5:1 للنص العادي (WCAG AA).
 *
 * الفئات تُحسب مقابل خلفيتين: خلفية الصفحة، وخلفية البطاقة (أبيض 4% فوقها)،
 * والأسوأ بينهما هو ما يُحكم به.
 */

export type Rgb = readonly [number, number, number];

export const APP_BACKGROUND: Rgb = [4, 6, 11];

export const MIN_TEXT_CONTRAST = 4.5;

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(srgbToLinear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/** لون شبه شفاف فوق خلفية → اللون الظاهر فعلاً. */
export function blendOver(foreground: Rgb, alpha: number, background: Rgb): Rgb {
  return [
    Math.round(foreground[0] * alpha + background[0] * (1 - alpha)),
    Math.round(foreground[1] * alpha + background[1] * (1 - alpha)),
    Math.round(foreground[2] * alpha + background[2] * (1 - alpha)),
  ] as const;
}

export const CARD_BACKGROUND: Rgb = blendOver([255, 255, 255], 0.04, APP_BACKGROUND);

/** ألوان النص الرمادية المستخدمة فعلاً في التطبيق (Tailwind). */
export const TEXT_PALETTE: Record<string, Record<string, Rgb>> = {
  neutral: {
    "300": [212, 212, 212],
    "400": [163, 163, 163],
    "500": [115, 115, 115],
    "600": [82, 82, 82],
    "700": [64, 64, 64],
  },
  slate: {
    "300": [203, 213, 225],
    "400": [148, 163, 184],
    "500": [100, 116, 139],
    "600": [71, 85, 105],
  },
  zinc: {
    "400": [161, 161, 170],
    "500": [113, 113, 122],
  },
};

/** --color-text-secondary */
export const SECONDARY_TEXT: Rgb = [182, 194, 217];

/**
 * فئة نص → لونها الظاهر فوق خلفية معيّنة، أو null إذا لم تكن فئة نص نعرفها.
 */
export function resolveTextClass(className: string, background: Rgb): Rgb | null {
  const white = /^text-white\/(\d+)$/.exec(className);
  if (white) return blendOver([255, 255, 255], Number(white[1]) / 100, background);

  const palette = /^text-(neutral|slate|zinc)-(\d+)$/.exec(className);
  if (palette) {
    return TEXT_PALETTE[palette[1]]?.[palette[2]] ?? null;
  }

  const secondary = /^text-text-secondary(?:\/(\d+))?$/.exec(className);
  if (secondary) {
    const alpha = secondary[1] ? Number(secondary[1]) / 100 : 1;
    return blendOver(SECONDARY_TEXT, alpha, background);
  }

  return null;
}

/** أسوأ تباين لفئة نص مقابل خلفية الصفحة وخلفية البطاقة. */
export function worstTextContrast(className: string): number | null {
  const onPage = resolveTextClass(className, APP_BACKGROUND);
  const onCard = resolveTextClass(className, CARD_BACKGROUND);
  if (!onPage || !onCard) return null;
  return Math.min(contrastRatio(onPage, APP_BACKGROUND), contrastRatio(onCard, CARD_BACKGROUND));
}

/** كل فئة نص من الفئات المدعومة داخل نص مصدري. */
export function textClassesIn(source: string): string[] {
  const pattern = /text-(?:white\/\d+|neutral-\d+|slate-\d+|zinc-\d+|text-secondary(?:\/\d+)?)/g;
  return [...new Set(source.match(pattern) ?? [])];
}

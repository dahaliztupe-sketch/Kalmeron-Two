import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';

/**
 * صفحة /quality كانت تكتب «تقييماً مستمرّاً» و«تقييم مستمرّ»، ولا شيء يشغّل
 * التقييم آلياً: لا مهمة في CI تستدعي npm run eval، ولا ملف
 * test/eval/last-run-summary.json في الشجرة، فالصفحة تعرض خط الأساس المعلَن
 * دائماً. الكلمة إذن وعد بلا شيء خلفه، والصفحة نفسها تقول في مكان آخر إن
 * القياس الآلي غير موصول.
 */
describe('/quality copy', () => {
  const page = readFileSync('app/quality/page.tsx', 'utf8');
  const hasSnapshot = existsSync('test/eval/last-run-summary.json');

  it('does not claim a continuous evaluation while nothing runs it', () => {
    if (hasSnapshot) return;
    expect(page).not.toContain('تقييم مستمرّ');
    expect(page).not.toContain('تقييماً مستمرّاً');
  });

  it('keeps saying the shown figure is a declared baseline', () => {
    expect(page).toContain('خط أساس مُعلَن');
  });
});

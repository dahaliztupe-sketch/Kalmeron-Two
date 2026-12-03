import re, sys

files = [
 'app/(dashboard)/arabic-templates/page.tsx',
 'app/(dashboard)/benchmarking/page.tsx',
 'app/(dashboard)/cap-table/page.tsx',
 'app/(dashboard)/competitor-watch/page.tsx',
 'app/(dashboard)/email-ai/page.tsx',
 'app/(dashboard)/financial-model/page.tsx',
 'app/(dashboard)/growth-lab/page.tsx',
 'app/(dashboard)/hr-ai/page.tsx',
 'app/(dashboard)/legal-ai/page.tsx',
 'app/(dashboard)/market-intelligence/page.tsx',
 'app/(dashboard)/sales-coach/page.tsx',
 'app/(dashboard)/smart-pricing/page.tsx',
 'app/(dashboard)/term-sheet-analyzer/page.tsx',
]

IMPORT = 'import { isRedirectedPath } from "@/src/lib/seo/redirected-paths";'

for f in files:
    s = open(f, encoding='utf-8').read()
    n = s.count('].map(({ href,')
    if n == 0:
        print('SKIP (no pattern)', f); continue
    s = s.replace('].map(({ href,', '].filter(({ href }) => !isRedirectedPath(href)).map(({ href,')
    if IMPORT not in s:
        # insert after the first block of imports: find last line starting with 'import '
        lines = s.split('\n')
        last = max(i for i, l in enumerate(lines) if l.startswith('import '))
        lines.insert(last + 1, IMPORT)
        s = '\n'.join(lines)
    open(f, 'w', encoding='utf-8').write(s)
    print('patched', f, 'x' + str(n))

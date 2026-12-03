def rep(path, pairs):
    s = open(path, encoding='utf-8').read()
    for a, b in pairs:
        if a not in s:
            print('MISS', path, a[:50]); continue
        s = s.replace(a, b)
    open(path, 'w', encoding='utf-8').write(s)

rep('app/(dashboard)/lab/page.tsx', [
('    href: "/brand-voice",\n    label: "صوت العلامة التجارية",',
 '    href: q("ساعدني في تحديد صوت العلامة التجارية وأسلوب تواصلها مع جمهوري المصري"),\n    label: "صوت العلامة التجارية",'),
])

rep('app/(dashboard)/weekly-report/_weekly-client.tsx', [
('href="/okr"', 'href="/plan"'),
])

rep('app/(dashboard)/investor/demo-mode/page.tsx', [
('{ label: "إعداد حساب نموذجي ببيانات شركة واقعية", href: "/brand-voice" }',
 '{ label: "إعداد حساب نموذجي ببيانات شركة واقعية", href: "/chat" }'),
])

rep('components/layout/Footer.tsx', [
('            <FLink href="/success-museum">متحف النجاح</FLink>\n', ''),
])
print('done')

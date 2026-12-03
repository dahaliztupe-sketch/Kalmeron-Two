import fs from 'fs';
import { execSync } from 'child_process';

const cfg = fs.readFileSync('next.config.ts', 'utf8');
const re = /\{\s*source:\s*'([^']+)',\s*destination:\s*'([^']+)',\s*permanent:\s*(true|false)\s*\}/g;
const redirects = [...cfg.matchAll(re)].map(m => ({ source: m[1], dest: m[2], permanent: m[3] === 'true' }));

function pageExists(p) {
  const clean = p.replace(/^\//, '');
  try {
    const r = execSync(`find app -path '*${clean}/page.tsx' | head -1`).toString().trim();
    return r !== '';
  } catch { return false; }
}

const rows = [];
for (const r of redirects) {
  const hits = execSync(`grep -rn --include=*.tsx --include=*.ts -F -e "\\"${r.source}\\"" -e "'${r.source}'" app src components 2>/dev/null | grep -v '.next' | grep -v redirected-paths.ts | grep -v 'next.config' || true`).toString().trim();
  const n = hits ? hits.split('\n').length : 0;
  if (n > 0) rows.push({ ...r, n, pageExists: pageExists(r.source), hits });
}
rows.sort((a, b) => b.n - a.n);
let totalLinks = 0, frozenWithPage = 0;
for (const r of rows) { totalLinks += r.n; if (r.pageExists) frozenWithPage++; }
console.log(rows.map(r => `${r.n}\t${r.source} -> ${r.dest}\tpageExists=${r.pageExists}\tpermanent=${r.permanent}`).join('\n'));
console.log(`\nredirected paths: ${redirects.length}; linked ones: ${rows.length}; total link sites: ${totalLinks}; of those paths, page still exists: ${frozenWithPage}`);
fs.writeFileSync('/tmp/redir-links.txt', rows.map(r => `## ${r.source} -> ${r.dest} (pageExists=${r.pageExists}, permanent=${r.permanent})\n${r.hits}`).join('\n\n'));

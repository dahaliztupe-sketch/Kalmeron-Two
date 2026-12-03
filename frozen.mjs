import fs from 'fs';
import { execSync } from 'child_process';

const cfg = fs.readFileSync('next.config.ts', 'utf8');
const lines = cfg.split('\n');
const start = lines.findIndex(l => l.includes('Frozen (2026-12)'));
const frozen = [];
for (let i = start; i < lines.length; i++) {
  const l = lines[i];
  if (l.trim().startsWith('//') && !l.includes('Frozen') && i > start + 3) break;
  const m = l.match(/\{\s*source:\s*'([^']+)',\s*destination:\s*'([^']+)',\s*permanent:\s*(true|false)\s*\}/);
  if (m && m[3] === 'false') frozen.push({ source: m[1], dest: m[2] });
}

const rows = [];
for (const f of frozen) {
  const clean = f.source.replace(/^\//, '');
  let pagePath = '';
  try {
    pagePath = execSync(`find app -path '*${clean}/page.tsx' | head -1`).toString().trim();
  } catch { }
  let loc = 0, files = 0, title = '';
  if (pagePath) {
    const dir = pagePath.replace(/\/page\.tsx$/, '');
    const out = execSync(`find "${dir}" -name '*.tsx' -o -name '*.ts' | wc -l; find "${dir}" \\( -name '*.tsx' -o -name '*.ts' \\) -exec cat {} + | wc -l`).toString().trim().split('\n');
    files = parseInt(out[0]); loc = parseInt(out[1]);
    const meta = execSync(`grep -m1 -oE "title: \\"[^\\"]+\\"|title: '[^']+'" "${pagePath}" || true`).toString().trim();
    title = meta.replace(/^title:\s*/, '');
  }
  rows.push({ ...f, pagePath: pagePath || '(page deleted)', files, loc, title });
}

rows.sort((a, b) => b.loc - a.loc);
console.log(rows.map(r => `${r.source}\t${r.pagePath === '(page deleted)' ? 'DELETED' : r.files + ' files/' + r.loc + ' lines'}\t${r.title}`).join('\n'));
console.log(`\nfrozen (permanent:false) count: ${rows.length}; with page still present: ${rows.filter(r => r.pagePath !== '(page deleted)').length}`);

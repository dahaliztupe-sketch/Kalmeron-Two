import fs from 'fs';
import { execSync } from 'child_process';

const cfg = fs.readFileSync('next.config.ts', 'utf8');
const redirects = [...cfg.matchAll(/\{\s*source:\s*'([^']+)',\s*destination:\s*'([^']+)',\s*permanent:\s*(true|false)\s*\}/g)]
  .map(m => ({ source: m[1], dest: m[2], permanent: m[3] === 'true' }));

const bySource = new Map(redirects.map(r => [r.source, r]));

const rows = [];
for (const r of redirects) {
  // self redirect
  if (r.source === r.dest) rows.push({ kind: 'SELF', ...r });
  // chain: destination itself redirected
  else if (bySource.has(r.dest)) rows.push({ kind: 'CHAIN', ...r, to: bySource.get(r.dest).dest });
  // page exists but route is redirected
  else {
    const clean = r.source.replace(/^\//, '');
    let exists = '';
    try { exists = execSync(`find app -path '*${clean}/page.tsx' | head -1`).toString().trim(); } catch { }
    if (exists && !r.source.includes(':') && r.dest !== '/dashboard') rows.push({ kind: 'PAGE-EXISTS', ...r, file: exists });
  }
}
console.log(rows.map(r => `${r.kind}\t${r.source} -> ${r.dest}${r.to ? ' -> ' + r.to : ''}${r.file ? '  [' + r.file + ']' : ''}`).join('\n') || 'none');
console.log('total redirects:', redirects.length);

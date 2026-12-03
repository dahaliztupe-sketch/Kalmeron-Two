import { readFileSync, readdirSync, statSync, existsSync } from 'fs';
import { join } from 'path';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
const scripts = JSON.stringify(pkg.scripts || {});
const skip = ['.next', 'node_modules', '.git', 'coverage', 'playwright-report', 'test-results'];
const files = [];
function walk(p) {
  if (!existsSync(p)) return;
  const st = statSync(p);
  if (st.isDirectory()) {
    if (skip.some(s => p.includes(s))) return;
    for (const e of readdirSync(p)) walk(join(p, e));
  } else if (/\.(ts|tsx|js|jsx|mjs|cjs|css|yaml|yml|json)$/.test(p) && !p.endsWith('package-lock.json')) files.push(p);
}
walk('.');

const contents = files.map(f => [f, readFileSync(f, 'utf8')]);

for (const d of Object.keys(deps)) {
  const base = d.startsWith('@') ? d.split('/').slice(0, 2).join('/') : d;
  const esc = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const importRe = new RegExp(`(from\\s*|import\\(\\s*|require\\(\\s*)['"\`]${esc}(/[^'"\`]*)?['"\`]`, 'g');
  const atImportRe = new RegExp(`@import\\s+['"\`]${esc}`, 'g');
  const hits = [];
  for (const [f, c] of contents) {
    const m = c.match(importRe) || c.match(atImportRe);
    if (m) hits.push(f + ' x' + m.length);
  }
  const scriptHit = scripts.includes(base) || scripts.includes(base.split('/').pop());
  const configHit = contents.filter(([f, c]) => /(eslint\.config|tailwind\.config|postcss\.config|vitest\.config|playwright\.config|next\.config|tsconfig|globals\.css)/.test(f) && c.includes(base)).map(([f]) => f);
  if (hits.length === 0 && !scriptHit && configHit.length === 0) {
    console.log(`UNUSED ${base}@${deps[d]}`);
  } else if (hits.length === 0) {
    console.log(`config/script-only ${base}: scripts=${scriptHit} configs=${configHit.join(',')}`);
  }
}

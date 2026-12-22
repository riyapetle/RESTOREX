/**
 * scripts/check-syntax.mjs — fast syntax gate for the source tree.
 * Uses the parser Vite 8 already ships with (rolldown's oxc bindings), so no
 * extra dependency is added. Reports parse errors only; run `npm run build`
 * for the real bundle check. Usage: node scripts/check-syntax.mjs [path...]
 */
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { parseSync } from 'rolldown/experimental';

const roots = process.argv.slice(2).length ? process.argv.slice(2) : ['src'];
const files = [];

for (const root of roots) {
  if (!statSync(root).isDirectory()) { files.push(root); continue; }
  for (const entry of readdirSync(root)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const full = join(root, entry);
    if (statSync(full).isDirectory()) files.push(...readdirSync(full).map((f) => join(full, f)));
    else files.push(full);
  }
}

let bad = 0;
for (const file of files) {
  if (!['.js', '.jsx', '.mjs'].includes(extname(file))) continue;
  const result = parseSync(file, readFileSync(file, 'utf8'), { lang: 'jsx' });
  const errors = (result.errors || []).filter((e) => e.severity === 'Error' || e.kind === 'parse');
  if (errors.length) {
    bad += 1;
    console.log(`FAIL ${file}`);
    for (const e of errors.slice(0, 4)) console.log(`     ${e.message}${e.labels?.[0] ? ` (line ${e.labels[0].lineIndex + 1})` : ''}`);
  }
}

console.log(bad ? `\n${bad} file(s) with parse errors` : 'All parsed cleanly');
process.exit(bad ? 1 : 0);

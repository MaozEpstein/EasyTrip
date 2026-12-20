// Builds the static demo for GitHub Pages into dist-pages/: the Vite app (in demo mode, under /<repo>/) plus the
// ready-made trips as JSON files, which src/demo.ts serves in place of the server. Run with: npm run build:pages
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { EXAMPLES_DIR, exampleTrip, listExamples } from '../server/examples';

const base = process.env.PAGES_BASE ?? '/EasyTrip/';
const out = path.resolve('dist-pages');

rmSync(out, { recursive: true, force: true });
execFileSync(process.execPath, [path.resolve('node_modules/vite/bin/vite.js'), 'build', '--base', base, '--outDir', out, '--emptyOutDir'], {
  stdio: 'inherit',
  env: { ...process.env, VITE_DEMO: '1' },
});

const list = listExamples(EXAMPLES_DIR);
mkdirSync(path.join(out, 'demo', 'examples'), { recursive: true });
writeFileSync(path.join(out, 'demo', 'examples.json'), JSON.stringify(list));
for (const { id } of list) writeFileSync(path.join(out, 'demo', 'examples', `${id}.json`), JSON.stringify(exampleTrip(id, EXAMPLES_DIR)));
// Pages answers unknown addresses with 404.html: the app itself, so a reload on any address still opens it.
copyFileSync(path.join(out, 'index.html'), path.join(out, '404.html'));
writeFileSync(path.join(out, '.nojekyll'), '');
// The install manifest names its files from the site root; on a project page they live under the repo's address.
const manifest = path.join(out, 'manifest.webmanifest');
writeFileSync(manifest, readFileSync(manifest, 'utf8').replace(/"(\/[^"]*)"/g, (_m, p: string) => `"${base}${p.slice(1)}"`));
console.log(`Pages demo ready in dist-pages/ (base ${base}, ${list.length} examples)`);

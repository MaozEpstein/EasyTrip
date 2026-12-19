// Builds EasyTrip for Vercel in the Build Output API format (.vercel/output):
//   static/            the Vite build (dist/)
//   functions/api.func the Express server, bundled into one file, with the files it reads (examples/, data/jewish/)
// Run after `vite build` (npm run build:vercel does both).
import { build } from 'esbuild';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, '.vercel', 'output');
const fn = path.join(out, 'functions', 'api.func');

if (!existsSync(path.join(root, 'dist', 'index.html'))) throw new Error('dist/ is missing: run `vite build` first.');
await rm(out, { recursive: true, force: true });
await mkdir(path.join(fn, 'server'), { recursive: true });

// The server in one file. server/jewish.ts and server/vegan.ts find data/ relative to the file they run from,
// so the bundle sits in <function>/server/ and data/ beside it.
await build({
  entryPoints: [path.join(root, 'scripts', 'vercel', 'entry.ts')],
  outfile: path.join(fn, 'server', 'index.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  alias: { '@anthropic-ai/claude-agent-sdk': path.join(root, 'scripts', 'vercel', 'agent-sdk-stub.mjs') },
  banner: { js: "import { createRequire as __cr } from 'node:module'; import { fileURLToPath as __fu } from 'node:url'; import { dirname as __dn } from 'node:path'; const require = __cr(import.meta.url); const __filename = __fu(import.meta.url); const __dirname = __dn(__filename);" },
  logLevel: 'info',
});

await cp(path.join(root, 'examples'), path.join(fn, 'examples'), { recursive: true });
if (existsSync(path.join(root, 'data', 'jewish'))) await cp(path.join(root, 'data', 'jewish'), path.join(fn, 'data', 'jewish'), { recursive: true });
await writeFile(path.join(fn, 'package.json'), JSON.stringify({ type: 'module' }));
await writeFile(
  path.join(fn, '.vc-config.json'),
  JSON.stringify({ runtime: 'nodejs22.x', handler: 'server/index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, supportsResponseStreaming: true, maxDuration: 300 }, null, 2),
);

await cp(path.join(root, 'dist'), path.join(out, 'static'), { recursive: true });
await writeFile(
  path.join(out, 'config.json'),
  JSON.stringify({ version: 3, routes: [{ src: '/api/(.*)', dest: '/api?__p=$1' }, { handle: 'filesystem' }] }, null, 2),
);
console.log('Vercel output ready in .vercel/output');

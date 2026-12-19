// Builds the synagogue and Chabad data for the whole world, one region at a time, in a sensible order.
//
//   npm run jewish:world                       run the queue (it stops by itself when it is done)
//   npm run jewish:world -- --window 22-7      only start a download between 22:00 and 07:00
//   npm run jewish:world -- --parallel 1       how many downloads at once (3 unless said; never more than 4)
//   npm run jewish:world -- --only liechtenstein,monaco     just these regions
//   npm run jewish:world -- --list             show the order and what is already done, then stop
//   npm run jewish:world -- --status           how far it has got, what it is doing now, and the next countries
//   npm run jewish:world -- --register         add files already in data/jewish to the manifest, then stop
//
// To stop: create an empty file data/jewish/.stop (it finishes the regions in hand), or press Ctrl+C.
// To go on: run it again. What is done is remembered (data/jewish/queue.json) and is not repeated.
//
// Each region is a country file from download.geofabrik.de (OpenStreetMap data, ODbL). A very big country is
// taken in its own parts. The big download is deleted once the few kilobytes we need are out of it, and it all
// lives outside the project folder (AUTOROUTE_OSM_WORK, or the system temp folder), so a cloud-synced folder
// does not copy gigabytes. The work is kept gentle: a few downloads at once (fewer when the server asks), and the
// extraction runs at low priority, one region at a time.
//
// Nothing personal leaves the machine: only the downloads of public map files.

import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA = join(HERE, '..', 'data', 'jewish');
const WORK = process.env.AUTOROUTE_OSM_WORK || join(tmpdir(), 'autoroute-osm');
const UA = 'EasyTrip-MVP/0.1 (trip planner; local development)';
const BIG = 2.0e9; // a country file bigger than this is taken in parts
const STATE = join(DATA, 'queue.json');
const MANIFEST = join(DATA, 'manifest.json');
const STOP = join(DATA, '.stop');

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

// Where to begin: places a traveller who keeps Shabbat is likely to go, then the rest of the world.
const FIRST = [
  'israel-and-palestine', 'hungary', 'austria', 'italy', 'georgia', 'czech-republic', 'poland', 'germany', 'france', 'great-britain', 'spain',
  'portugal', 'greece', 'croatia', 'slovakia', 'slovenia', 'netherlands', 'belgium', 'switzerland', 'romania', 'turkey',
  'morocco', 'us', 'canada', 'mexico', 'argentina', 'brazil', 'thailand', 'india', 'japan', 'ukraine', 'cyprus',
  'bulgaria', 'serbia', 'lithuania', 'latvia', 'estonia', 'denmark', 'sweden', 'norway', 'finland', 'ireland-and-northern-ireland', 'malta',
  'australia', 'new-zealand', 'south-africa', 'peru', 'chile', 'colombia', 'panama', 'haiti-and-domrep', 'egypt', 'jordan',
  'gcc-states', 'russia',
];
// Files that only repeat what others already bring: whole groups of countries, and the parts of a country taken whole.
const SKIP = new Set(['dach', 'alps', 'britain-and-ireland', 'sea', 'england', 'scotland', 'wales', 'south-africa-and-lesotho']);
// The five US regions hold every state. Only the islands are in none of them.
const repeats = (id) => SKIP.has(id) || (id.startsWith('us/') && !['us/puerto-rico', 'us/us-virgin-islands'].includes(id));
// After that: by region of the world.
const WORLD = ['europe', 'north-america', 'central-america', 'south-america', 'asia', 'africa', 'australia-oceania', 'russia'];

const log = (...m) => console.log(new Date().toTimeString().slice(0, 8), ...m);
const readJson = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const writeJson = (file, data) => {
  writeFileSync(`${file}.tmp`, JSON.stringify(data));
  renameSync(`${file}.tmp`, file);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(DATA, { recursive: true });
mkdirSync(WORK, { recursive: true });
const state = readJson(STATE, { done: {}, failed: {}, sizes: {} });
const manifest = readJson(MANIFEST, { regions: [] });
// Looking at the queue (--list, --status) must never write: the running queue owns these files.
const readOnly = flag('list') || flag('status');
const saveState = () => {
  if (!readOnly) writeJson(STATE, state);
};
const saveManifest = () => writeJson(MANIFEST, manifest);

async function get(url, init = {}) {
  const res = await fetch(url, { ...init, headers: { 'User-Agent': UA, ...(init.headers ?? {}) } });
  return res;
}

// --- The list of regions Geofabrik has ---------------------------------------------------------------------------
async function loadIndex() {
  const cache = join(WORK, 'index.json');
  let data = null;
  if (existsSync(cache) && Date.now() - statSync(cache).mtimeMs < 7 * 86400_000) data = readJson(cache, null);
  if (!data) {
    const res = await get('https://download.geofabrik.de/index-v1-nogeom.json');
    if (!res.ok) throw new Error(`index: ${res.status}`);
    data = await res.json();
    writeJson(cache, data);
  }
  const byId = new Map();
  const children = new Map();
  for (const f of data.features) {
    const p = f.properties;
    byId.set(p.id, p);
    if (p.parent) children.set(p.parent, [...(children.get(p.parent) ?? []), p.id]);
  }
  return { byId, children };
}

async function sizeOf(region) {
  if (state.sizes[region.id]) return state.sizes[region.id];
  const res = await get(region.urls.pbf, { method: 'HEAD' });
  const n = Number(res.headers.get('content-length') ?? 0);
  if (n) {
    state.sizes[region.id] = n;
    saveState();
  }
  return n;
}

/** The regions to fetch for a name, in the order they should be done. A big one is taken in its own parts. */
async function unitsFor(id, index, out = []) {
  const region = index.byId.get(id);
  if (!region?.urls?.pbf || repeats(id)) return out;
  if (id in state.done || manifest.regions.some((r) => r.id === id)) return out;
  const kids = index.children.get(id) ?? [];
  if (kids.length && (await sizeOf(region)) > BIG) {
    for (const k of kids) await unitsFor(k, index, out);
  } else out.push(region);
  return out;
}

/** Every country (or country-sized region) in the order it will be taken. */
function orderNames(index) {
  const continents = new Set([...index.byId.values()].filter((r) => !r.parent).map((r) => r.id));
  const countries = [...index.byId.values()].filter((r) => r.parent && continents.has(r.parent)).map((r) => r.id);
  const order = [...FIRST];
  for (const w of WORLD) {
    if (w === 'russia') order.push('russia');
    else for (const c of countries.filter((x) => index.byId.get(x).parent === w)) order.push(c);
  }
  return [...new Set(order)].filter((n) => index.byId.get(n)?.urls?.pbf && !repeats(n));
}

/** The country a part belongs to: Bayern belongs to Germany. */
function countryOf(id, index) {
  // Climb until the next step up is a continent. Russia has no continent above it: it is a country of its own.
  const top = (x) => !index.byId.get(x)?.parent;
  let r = index.byId.get(id);
  while (r?.parent && !top(r.parent)) r = index.byId.get(r.parent);
  if (r?.parent === 'russia' || r?.id === 'russia') return 'russia';
  return r?.id ?? id;
}

async function plan(index) {
  const wanted = value('only')?.split(',').filter(Boolean);
  const names = wanted ?? orderNames(index);
  const units = [];
  for (const n of names) {
    if (!index.byId.has(n)) {
      log('unknown region:', n);
      continue;
    }
    await unitsFor(n, index, units);
  }
  return units;
}

let lanes = Math.min(4, Math.max(1, Number(value('parallel')) || 3));
let extracting = Promise.resolve();

// --- Work on one region ------------------------------------------------------------------------------------------
class Busy extends Error {}

async function md5(file) {
  const hash = createHash('md5');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

async function download(region, file) {
  const part = `${file}.part`;
  const note = `${file}.etag`;
  for (let attempt = 1; ; attempt++) {
    try {
      // The files are made anew every day: half of yesterday's and half of today's is not a file. The tag says which one it is.
      const tag = existsSync(note) ? readFileSync(note, 'utf8') : '';
      const have = tag && existsSync(part) ? statSync(part).size : 0;
      const res = await get(region.urls.pbf, have ? { headers: { Range: `bytes=${have}-`, 'If-Range': tag } } : {});
      if (res.status === 429 || res.status === 503) {
        await res.body?.cancel();
        throw new Busy(String(res.status));
      }
      if (res.status !== 416) {
        if (!res.ok) throw new Error(`download: ${res.status}`);
        writeFileSync(note, res.headers.get('etag') ?? '');
        // A line that goes quiet for two minutes is dropped and picked up again from where it was.
        const body = Readable.fromWeb(res.body);
        let quiet = setTimeout(() => body.destroy(new Error('no data for two minutes')), 120_000);
        body.on('data', () => {
          clearTimeout(quiet);
          quiet = setTimeout(() => body.destroy(new Error('no data for two minutes')), 120_000);
        });
        try {
          await pipeline(body, createWriteStream(part, { flags: res.status === 206 ? 'a' : 'w' }));
        } finally {
          clearTimeout(quiet);
        }
      }
      const sum = await get(`${region.urls.pbf}.md5`).then((r) => (r.ok ? r.text() : '')).catch(() => '');
      const want = /^[0-9a-f]{32}/.exec(sum)?.[0];
      if (want && (await md5(part)) !== want) {
        rmSync(part, { force: true });
        rmSync(note, { force: true });
        throw new Error('the file did not arrive whole');
      }
      renameSync(part, file);
      rmSync(note, { force: true });
      return;
    } catch (e) {
      if (e instanceof Busy) {
        if (lanes > 1) log(`the server is busy (${e.message}): ${--lanes} at a time from here`);
        if (attempt >= 12) throw e;
        await sleep(5 * 60_000);
      } else {
        if (attempt >= 5) throw e;
        log(`${region.id}: ${e.message}, trying again`);
        await sleep(20_000 * attempt);
      }
    }
  }
}

function python() {
  const venv = join(WORK, 'venv');
  const exe = join(venv, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  if (!existsSync(exe)) {
    const base = process.platform === 'win32' ? 'python' : 'python3';
    log('setting up the extraction tool (one time)…');
    if (spawnSync(base, ['-m', 'venv', venv], { stdio: 'inherit' }).status !== 0) throw new Error('Python is needed (python -m venv failed)');
    if (spawnSync(exe, ['-m', 'pip', 'install', '--quiet', 'osmium'], { stdio: 'inherit' }).status !== 0) throw new Error('pip install osmium failed');
  }
  return exe;
}

function extract(pbf, out) {
  return new Promise((resolve, reject) => {
    const child = spawn(python(), [join(HERE, 'extract-jewish.py'), pbf, out], { stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); // keep the computer usable meanwhile
    } catch {
      /* not allowed here: carry on at normal priority */
    }
    let said = '';
    child.stdout.on('data', (d) => (said += d));
    child.stderr.on('data', (d) => (said += d));
    child.on('close', (code) => (code === 0 ? resolve(said.trim()) : reject(new Error(said.trim().slice(-300) || `exit ${code}`))));
  });
}

// --- Boundary: a rough outline of the region, so the server knows where this file is the whole truth ----------------
function simplify(points, tol) {
  if (points.length < 3) return points;
  const [ax, ay] = points[0];
  const [bx, by] = points[points.length - 1];
  const len = Math.hypot(bx - ax, by - ay) || 1e-9;
  let far = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = Math.abs((by - ay) * points[i][0] - (bx - ax) * points[i][1] + bx * ay - by * ax) / len;
    if (d > far) {
      far = d;
      at = i;
    }
  }
  if (far <= tol) return [points[0], points[points.length - 1]];
  return [...simplify(points.slice(0, at + 1), tol).slice(0, -1), ...simplify(points.slice(at), tol)];
}

/** A closed ring is split at the point farthest from its start, since a chain that ends where it began has no direction. */
function simplifyRing(ring, tol) {
  let k = 1;
  let best = 0;
  for (let i = 1; i < ring.length - 1; i++) {
    const d = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]);
    if (d > best) {
      best = d;
      k = i;
    }
  }
  return [...simplify(ring.slice(0, k + 1), tol).slice(0, -1), ...simplify(ring.slice(k), tol)];
}

async function outline(region) {
  const res = await get(region.urls.geojson);
  if (!res.ok) throw new Error(`outline: ${res.status}`);
  const gj = await res.json();
  const geometry = gj.type === 'FeatureCollection' ? gj.features[0].geometry : (gj.geometry ?? gj);
  const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const rings = [];
  for (const poly of polys) {
    const ring = simplifyRing(poly[0], 0.01).map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
    const xs = ring.map((p) => p[0]);
    const ys = ring.map((p) => p[1]);
    // Specks of island are left out; they are not where anyone looks for a synagogue by this list.
    if (ring.length >= 4 && Math.max(...xs) - Math.min(...xs) + (Math.max(...ys) - Math.min(...ys)) > 0.1) rings.push(ring);
  }
  if (!rings.length) throw new Error('outline: nothing left');
  const all = rings.flat();
  const lat = all.map((p) => p[1]);
  const lng = all.map((p) => p[0]);
  return { bbox: [Math.min(...lat), Math.min(...lng), Math.max(...lat), Math.max(...lng)], polygon: rings };
}

async function register(region, file, count) {
  const { bbox, polygon } = await outline(region);
  manifest.regions = manifest.regions.filter((r) => r.id !== region.id);
  manifest.regions.push({ id: region.id, name: region.name, file, asOf: new Date().toISOString().slice(0, 10), count, bbox, polygon });
  saveManifest();
  state.done[region.id] = { at: new Date().toISOString(), count };
  delete state.failed[region.id];
  saveState();
}

async function doRegion(region) {
  const name = region.id.replaceAll('/', '-');
  const pbf = join(WORK, `${name}.osm.pbf`);
  const out = join(DATA, `${name}.json`);
  const size = await sizeOf(region);
  const free = statfsSync(WORK);
  if (size && free.bavail * free.bsize < size * 3) throw new Error('not enough free disk space');
  // A whole file left from a stopped run is used; one that cannot be read is fetched again.
  if (!existsSync(pbf)) {
    log(`${region.id}: downloading ${(size / 1e6) | 0} MB`);
    await download(region, pbf);
  }
  // One extraction at a time, whatever the number of downloads.
  const turn = extracting.then(() => extract(pbf, `${out}.tmp`));
  extracting = turn.catch(() => undefined);
  let said;
  try {
    said = await turn;
  } catch (e) {
    rmSync(pbf, { force: true });
    throw e;
  }
  renameSync(`${out}.tmp`, out);
  const count = JSON.parse(readFileSync(out, 'utf8')).length;
  await register(region, `${name}.json`, count);
  rmSync(pbf, { force: true });
  log(`${region.id}: ${said || `${count} places`}`);
}

// Starts only inside the allowed hours, e.g. --window 22-7.
async function waitForWindow() {
  const w = value('window');
  if (!w) return;
  const [from, to] = w.split('-').map(Number);
  const inside = () => {
    const h = new Date().getHours();
    return from <= to ? h >= from && h < to : h >= from || h < to;
  };
  if (!inside()) log(`outside ${w}, waiting…`);
  while (!inside()) {
    if (existsSync(STOP)) return;
    await sleep(60_000);
  }
}

async function main() {
  const index = await loadIndex();

  if (flag('register')) {
    // Files made earlier by hand: give each one its outline and put it in the manifest.
    const { readdirSync } = await import('node:fs');
    for (const f of readdirSync(DATA).filter((n) => n.endsWith('.json') && !['manifest.json', 'queue.json'].includes(n))) {
      const id = f.slice(0, -5);
      const region = index.byId.get(id);
      if (!region || manifest.regions.some((r) => r.id === id)) continue;
      await register(region, f, JSON.parse(readFileSync(join(DATA, f), 'utf8')).length);
      log('registered', id);
    }
    return;
  }

  const units = await plan(index);
  if (flag('status')) {
    const names = orderNames(index);
    const pending = new Map();
    for (const u of units) pending.set(countryOf(u.id, index), [...(pending.get(countryOf(u.id, index)) ?? []), u]);
    const doneCountries = names.filter((n) => !pending.has(n));
    const mb = (n) => (n ? `${(n / 1e6) | 0} MB` : 'size unknown');
    // What is being worked on: the files the queue keeps in its work folder while it is busy with one.
    const busy = existsSync(WORK) ? (await import('node:fs')).readdirSync(WORK).filter((f) => /\.osm\.pbf(\.part)?$/.test(f)) : [];
    console.log(`Parts:     ${manifest.regions.length} done, ${units.length} to do (${state.failed ? Object.keys(state.failed).length : 0} failed before)`);
    console.log(`Countries: ${doneCountries.length} of ${names.length} complete, ${pending.size} left`);
    if (!busy.length) console.log('Now:       nothing is being downloaded (the queue may be stopped, or between parts)');
    for (const f of busy) {
      const id = f.replace(/\.osm\.pbf(\.part)?$/, '');
      const file = join(WORK, f);
      const have = statSync(file).size;
      const total = state.sizes[id] ?? 0;
      const fresh = Date.now() - statSync(file).mtimeMs < 3 * 60_000;
      const stage = f.endsWith('.part') ? `downloading ${total ? `${Math.round((have / total) * 100)}%` : mb(have)}` : 'extracting';
      console.log(`Now:       ${id} (${index.byId.get(countryOf(id, index))?.name ?? '?'}) - ${stage}${fresh || stage === 'extracting' ? '' : ' [no progress for 3 minutes: stopped?]'}`);
    }
    console.log('\nNext 20 countries:');
    [...pending.entries()].slice(0, 20).forEach(([c, parts], i) => {
      const known = parts.reduce((a, u) => a + (state.sizes[u.id] ?? 0), 0);
      console.log(`${String(i + 1).padStart(2)}. ${index.byId.get(c)?.name ?? c}${parts.length > 1 ? ` - ${parts.length} parts` : ''}${known ? `, about ${mb(known)}` : ''}`);
    });
    return;
  }
  if (flag('list')) {
    log(`${units.length} regions to do, ${manifest.regions.length} done`);
    console.log(units.map((u, i) => `${i + 1}. ${u.id}${state.sizes[u.id] ? ` (${(state.sizes[u.id] / 1e6) | 0} MB)` : ''}`).join('\n'));
    return;
  }

  rmSync(STOP, { force: true });
  log(`${units.length} regions to do. Stop by creating ${STOP}`);
  const retry = [];
  const queue = [...units];
  const lane = async (n) => {
    await sleep(n * 3000);
    while (queue.length && n < lanes) {
      await waitForWindow();
      if (existsSync(STOP) || !queue.length) return;
      const region = queue.shift();
      try {
        await doRegion(region);
      } catch (e) {
        log(`${region.id}: failed (${e.message})`);
        state.failed[region.id] = { at: new Date().toISOString(), error: String(e.message).slice(0, 300) };
        saveState();
        retry.push(region);
      }
      await sleep(2000);
    }
  };
  await Promise.all(Array.from({ length: lanes }, (_, n) => lane(n)));
  if (existsSync(STOP)) return log('stop file found, stopping');
  for (const region of retry) {
    if (existsSync(STOP)) break;
    log(`${region.id}: trying once more`);
    try {
      await doRegion(region);
    } catch (e) {
      log(`${region.id}: failed again (${e.message})`);
    }
  }
  log('finished');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

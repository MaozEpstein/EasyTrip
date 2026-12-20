// Second pass: places still without a photo get the nearest Wikimedia Commons photo taken at the spot (<= 250 m),
// else the Wikidata main image of the place's Wikipedia article. Slow on purpose.
// Run: node --use-system-ca --import tsx scripts/fill-example-photos-commons.ts [file-substring]
import fs from 'node:fs';
import path from 'node:path';

const UA = { 'user-agent': 'EasyTrip-example-builder/1.0 (open source trip planner)' };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function api(url: string): Promise<any | null> {
  for (let i = 0; i < 4; i++) {
    const res = await fetch(url, { headers: UA }).catch(() => null);
    if (res?.ok) return res.json();
    await wait(res?.status === 429 ? 60000 : 5000);
  }
  return null;
}
const BAD = /(map|logo|flag|coat|diagram|plan|sign|icon|scheme|poster|panorama_of_the_)/i;
async function nearPhoto(lat: number, lng: number): Promise<string | null> {
  const q = new URLSearchParams({ action: 'query', format: 'json', generator: 'geosearch', ggsnamespace: '6', ggscoord: `${lat}|${lng}`, ggsradius: '250', ggslimit: '15', prop: 'imageinfo', iiprop: 'url|mime|size', iiurlwidth: '640' });
  const d = await api(`https://commons.wikimedia.org/w/api.php?${q}`);
  const files = Object.values<any>(d?.query?.pages ?? {})
    .filter((p) => /image\/jpeg/.test(p.imageinfo?.[0]?.mime ?? '') && (p.imageinfo[0].width ?? 0) >= 800 && !BAD.test(p.title))
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  return files[0]?.imageinfo?.[0]?.thumburl ?? null;
}

const dir = path.resolve('examples');
const only = process.argv[2];
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json') && (!only || x.includes(only)))) {
  const file = path.join(dir, f);
  const raw = fs.readFileSync(file, 'utf8');
  const data = JSON.parse(raw);
  let added = 0;
  for (const p of Object.values<any>(data.trip?.places ?? {})) {
    if (p.imageUrl || typeof p.lat !== 'number' || p.category === 'food') continue;
    const url = await nearPhoto(p.lat, p.lng);
    await wait(2500);
    if (url) { p.imageUrl = url; added++; console.log(f, '+', p.lookup || p.name); }
  }
  fs.writeFileSync(file, JSON.stringify(data, null, raw.startsWith('{\n  "') ? 2 : 1) + (raw.endsWith('\n') ? '\n' : ''));
  console.log(f, 'added', added);
}

// Fills missing place photos in examples/*.json from Wikipedia (asks slowly: the source allows ~10 requests a minute).
// Run: node --use-system-ca --import tsx scripts/fill-example-photos.ts [file-substring]
import fs from 'node:fs';
import path from 'node:path';
import { placePhoto } from '../server/enrich';

const dir = path.resolve('examples');
const only = process.argv[2];
const SKIP = new Set(['food', 'lodging', 'stay', 'transport']);
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json') && (!only || x.includes(only)))) {
  const file = path.join(dir, f);
  const raw = fs.readFileSync(file, 'utf8');
  const data = JSON.parse(raw);
  const places = Object.values<any>(data.trip?.places ?? {});
  let added = 0;
  for (const p of places) {
    if (p.imageUrl || typeof p.lat !== 'number' || SKIP.has(p.category)) continue;
    const name = (p.lookup || p.name) as string;
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await placePhoto(name, p.area ?? '', { lat: p.lat, lng: p.lng }, p.category === 'nature' || p.category === 'sight' || p.category === 'hike').catch(() => null);
      if (r?.answered) { if (r.imageUrl) { p.imageUrl = r.imageUrl; added++; console.log(f, '+', name); } break; }
      await new Promise((r) => setTimeout(r, 30000));
    }
    fs.writeFileSync(file, JSON.stringify(data, null, raw.startsWith('{\n  "') ? 2 : 1) + (raw.endsWith('\n') ? '\n' : ''));
  }
  console.log(f, 'added', added);
}

import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import type { Comparison } from '../../shared/compare';
import { VERSION_COLORS } from '../lib/compare';
import { hebrewLabels, quietRoads } from '../lib/mapSkin';

if (maplibregl.getRTLTextPluginStatus() === 'unavailable') {
  void maplibregl.setRTLTextPlugin(`${import.meta.env.BASE_URL}vendor/mapbox-gl-rtl-text.js`, true).catch(() => undefined);
}

/** The routes of all the versions on one map: each in its colour, with the stops they all share drawn on top. */
export function CompareMap({ c }: { c: Comparison }) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [shown, setShown] = useState<boolean[]>(() => c.labels.map(() => true));
  const [failed, setFailed] = useState(false);
  const color = (i: number) => VERSION_COLORS[i % VERSION_COLORS.length];

  useEffect(() => {
    if (!box.current) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({ container: box.current, style: 'https://tiles.openfreemap.org/styles/liberty', center: [14, 44], zoom: 3, attributionControl: false, dragRotate: false, pitchWithRotate: false, cooperativeGestures: true });
    } catch {
      setFailed(true);
      return;
    }
    mapRef.current = map;
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    map.on('error', () => undefined);
    map.on('style.load', () => {
      hebrewLabels(map);
      quietRoads(map);
      const bounds = new maplibregl.LngLatBounds();
      c.paths.forEach((p, i) => {
        // The way through the stops, then the stops; a version with no stops yet shows where it sleeps.
        const pts = (p.stops.length ? p.stops : p.bases).map((x) => [x.lng, x.lat] as [number, number]);
        pts.forEach((x) => bounds.extend(x));
        map.addSource(`line-${i}`, { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts } } });
        map.addLayer({ id: `line-${i}`, type: 'line', source: `line-${i}`, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color(i), 'line-width': 3, 'line-opacity': 0.75, ...(p.stops.length ? {} : { 'line-dasharray': [2, 2] }) } });
        map.addSource(`dots-${i}`, { type: 'geojson', data: { type: 'FeatureCollection', features: (p.stops.length ? p.stops : p.bases).map((x) => ({ type: 'Feature', properties: { name: x.name, day: x.day, shared: 'shared' in x && x.shared }, geometry: { type: 'Point', coordinates: [x.lng, x.lat] } })) } });
        map.addLayer({ id: `dots-${i}`, type: 'circle', source: `dots-${i}`, paint: { 'circle-radius': 5, 'circle-color': color(i), 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
        // The stops every version has: a ring around the dot.
        map.addLayer({ id: `shared-${i}`, type: 'circle', source: `dots-${i}`, filter: ['==', ['get', 'shared'], true], paint: { 'circle-radius': 8.5, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#1b2430', 'circle-stroke-width': 2 } });
        map.addSource(`bases-${i}`, { type: 'geojson', data: { type: 'FeatureCollection', features: p.bases.map((x) => ({ type: 'Feature', properties: { name: `לינה: ${x.name}`, day: x.day }, geometry: { type: 'Point', coordinates: [x.lng, x.lat] } })) } });
        map.addLayer({ id: `bases-${i}`, type: 'circle', source: `bases-${i}`, paint: { 'circle-radius': 7, 'circle-color': '#fff', 'circle-stroke-color': color(i), 'circle-stroke-width': 3 } });
        for (const id of [`dots-${i}`, `bases-${i}`]) {
          map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'));
          map.on('mouseleave', id, () => (map.getCanvas().style.cursor = ''));
          map.on('click', id, (e) => {
            const f = e.features?.[0];
            if (!f) return;
            const name = String(f.properties?.name ?? '');
            const node = document.createElement('div');
            node.dir = 'rtl';
            node.style.cssText = 'font:600 13px Heebo,system-ui,sans-serif';
            node.textContent = `${name} · ${c.labels[i]}${f.properties?.day ? ` · יום ${f.properties.day}` : ''}`;
            new maplibregl.Popup({ closeButton: false, offset: 10 }).setLngLat((f.geometry as unknown as { coordinates: [number, number] }).coordinates).setDOMContent(node).addTo(map);
          });
        }
      });
      if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 40, maxZoom: 10, duration: 0 });
    });
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // The comparison does not change while the window is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    shown.forEach((on, i) => {
      for (const id of [`line-${i}`, `dots-${i}`, `shared-${i}`, `bases-${i}`]) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    });
  }, [shown]);

  if (failed) return <p className="rounded-2xl bg-white p-4 text-center text-[13px] text-ink-500 ring-1 ring-sand-200">המפה לא נטענה במכשיר הזה.</p>;
  const nothing = c.paths.every((p) => p.stops.length === 0 && p.bases.length === 0);
  if (nothing) return null;
  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-sand-200">
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 px-3 pt-3 pb-2">
        {c.labels.map((l, i) => (
          <button key={l + i} onClick={() => setShown((s) => s.map((x, j) => (j === i ? !x : x)))} aria-pressed={shown[i]} title={shown[i] ? 'להסתיר את הגרסה מהמפה' : 'להראות את הגרסה על המפה'} className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-semibold ring-1 transition ${shown[i] ? 'bg-white text-ink-800 ring-sand-300' : 'bg-sand-100 text-ink-400 ring-transparent line-through'}`}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: shown[i] ? color(i) : '#cbd2d9' }} />
            <span dir="auto">{l}</span>
          </button>
        ))}
      </div>
      <div ref={box} className="h-[380px] w-full max-md:h-[300px]" />
      <p className="px-3 py-2 text-center text-[12px] text-ink-500">נקודה: תחנה. עיגול לבן עם מסגרת צבעונית: לינה. טבעת כהה: תחנה שיש בכל הגרסאות. לחיצה על נקודה מראה את שמה. קו מקווקו: גרסה בלי תחנות, והוא עובר בין מקומות הלינה.</p>
    </div>
  );
}

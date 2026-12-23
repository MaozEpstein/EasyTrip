import { ArrowRight, BedDouble, Car, Check, Clock, ExternalLink, ImagePlus, Layers, Minus, Plane, Plus, PenTool, ScanSearch, Trash2, Undo2, X } from 'lucide-react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { haversineKm, shapeBox } from '../../shared/geo';
import { rideOn } from '../../shared/frame';
import { hebrewHours } from '../../shared/hours';
import { briefFor } from '../../shared/lodging';
import { tripEnds } from '../../shared/ends';
import { byRoad } from '../../shared/flights';
import { lightOf } from '../../shared/light';
import { baseReachKm, dayPlan, lodgingSlots, roadLine } from '../../shared/plan';
import type { Place, Stay } from '../../shared/types';
import { chaptersOf } from '../../shared/chapters';
import { CATEGORY, STAY_COLOR, chapterColor, dayColor, formatDuration } from '../lib/meta';
import { hebrewLabels, quietRoads } from '../lib/mapSkin';
import { useShownNearby } from '../lib/around';
import { layerOf } from '../../shared/layers';
import { fetchOutline } from '../lib/outline';
import { EndBadge } from './EndBadge';
import { usePhone } from '../lib/phone';
import { DEFAULT_MAP_HIDDEN, useApp } from '../store';
import { DayPicker } from './DayPicker';
import { FoodFacts, FoodSeals } from './FoodMarks';
import { EventTag } from './EventTag';
import { CategoryTag, PlaceImage } from './PlaceImage';
import { PhotoEditor, StayPanel } from './Stays';

// The bundler must be told where the map's worker file ends up, or the built app shows an empty map.
maplibregl.setWorkerUrl(workerUrl);

// Free vector map, no API key (OpenStreetMap data served by OpenFreeMap).
// A few drawings of the same map: a busy one can hide the plan, a quiet one lets it stand out.
const MAP_STYLES = [
  { id: 'liberty', label: 'רגילה', hint: 'כל הפרטים' },
  { id: 'positron', label: 'נקייה', hint: 'רקע בהיר ושקט, המסלול בולט' },
  { id: 'bright', label: 'צבעונית', hint: 'כבישים ושטחים מודגשים' },
  { id: 'dark', label: 'כהה', hint: 'רקע כהה' },
];
// What can be taken off the map, each on its own.
const MAP_LAYERS = [
  { id: 'routes', label: 'מסלולי הימים' },
  { id: 'stops', label: 'תחנות בטיול' },
  { id: 'suggestions', label: 'הצעות' },
  { id: 'lodging', label: 'לינה' },
  { id: 'bases', label: 'בסיסים ושלד' },
  { id: 'walk', label: 'טווח הליכה בשבת' },
];
const styleUrl = (id: string) => `https://tiles.openfreemap.org/styles/${MAP_STYLES.some((s) => s.id === id) ? id : 'liberty'}`;
const HOME: { center: [number, number]; zoom: number } = { center: [14, 44], zoom: 3.4 };

// Hebrew place names on the map need the right-to-left text plugin.
if (maplibregl.getRTLTextPluginStatus() === 'unavailable') {
  void maplibregl.setRTLTextPlugin(`${import.meta.env.BASE_URL}vendor/mapbox-gl-rtl-text.js`, true).catch(() => undefined);
}

interface RouteFeature {
  type: 'Feature';
  properties: { color: string; day: number; chapter?: string; quiet?: boolean };
  geometry: { type: 'LineString'; coordinates: number[][] };
}

/** A ring of points around a centre, as a map polygon. */
function circle(lat: number, lng: number, km: number): number[][] {
  return Array.from({ length: 49 }, (_, i) => {
    const a = (i / 48) * 2 * Math.PI;
    return [lng + (km / (111.32 * Math.cos((lat * Math.PI) / 180))) * Math.cos(a), lat + (km / 110.574) * Math.sin(a)];
  });
}

interface StopInfo {
  day: number;
  order: number;
}

export function MapView() {
  const trip = useApp((s) => s.trip);
  // Long trips come in chapters: a base wears the colour of its own.
  const chapters = useMemo(() => chaptersOf(trip), [trip]);
  const chapterOfDay = (day: number) => chapters?.find((c) => c.days.includes(day)) ?? null;
  const shownNow = useApp((s) => s.shownDays);
  const openChapter = chapters && shownNow?.length ? (chapters.find((c) => shownNow.every((d) => c.days.includes(d))) ?? null) : null;
  const pickChapter = (c: NonNullable<typeof chapters>[number]) => {
    useApp.getState().showDays(c.days);
    const points = c.legs.flatMap((l) => (l.base?.lat != null && l.base.lng != null ? [{ lat: l.base.lat, lng: l.base.lng }] : []));
    if (points.length) useApp.getState().dispatch({ type: 'focus_map', points });
  };
  const phone = usePhone();
  const focus = useApp((s) => s.focus);
  const hoveredId = useApp((s) => s.hoveredId);
  const selectedId = useApp((s) => s.selectedId);
  const setHovered = useApp((s) => s.setHovered);
  const setSelected = useApp((s) => s.setSelected);

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef(new Map<string, { el: HTMLDivElement; marker: maplibregl.Marker | null }>());
  const [ready, setReady] = useState(false);
  const focusNight = useApp((s) => s.focusNight);
  const outlines = useApp((s) => s.outlines);
  const roadsTick = useApp((s) => s.roadsTick);
  const movingStay = useApp((s) => s.movingStay);
  const [frameNote, setFrameNote] = useState('');
  const mapStyle = useApp((s) => s.mapStyle);
  const shownDays = useApp((s) => s.shownDays);
  const mapHidden = useApp((s) => s.mapHidden);
  const on = (layer: string) => !mapHidden.includes(layer);
  const hiddenKey = mapHidden.join();
  // Counts every time the map's drawing was (re)loaded: our own layers are put back, and their data with them.
  const [skin, setSkin] = useState(0);
  const [stylesOpen, setStylesOpen] = useState(false);
  // Synagogues and Chabad houses: off until asked for, and read for the part of the map on view.
  const [jewishPick, setJewishPick] = useState<boolean | null>(null);
  const [jewishNote, setJewishNote] = useState('');
  const [jewishTry, setJewishTry] = useState(0);
  const [jewishAsOf, setJewishAsOf] = useState('');
  const [jewishCount, setJewishCount] = useState<{ synagogue: number; chabad: number } | null>(null);
  const drawnStyle = useRef(mapStyle);
  // Drawing an area: corners are clicked one by one, and a double click closes the shape.
  const drawing = useApp((s) => s.drawing);
  const [corners, setCorners] = useState<number[][]>([]);
  const cornersRef = useRef(corners);
  cornersRef.current = corners;
  const finishRef = useRef<() => void>(() => undefined);
  const [drawNote, setDrawNote] = useState('');

  const { visible, stays, bases, ends, skeleton, spots, pinned, stopInfo, routes } = useMemo(() => {
    const stopInfo = new Map<string, StopInfo>();
    const routes: RouteFeature[] = [];
    for (const d of trip.days) {
      const stops = d.stops.map((id) => trip.places[id]).filter(Boolean);
      stops.forEach((p, i) => stopInfo.set(p.id, { day: d.number, order: i + 1 }));
      // The day's way: out of where the night was spent, through the stops, and on to where the next one is.
      // Each part follows its road once that is known, and is a straight line until then.
      const way = dayPlan(trip, d.number).points;
      if (stops.length && way.length > 1) {
        const coordinates = way.slice(1).flatMap((to, i): [number, number][] => roadLine(way[i], to) ?? [[way[i].lng, way[i].lat], [to.lng, to.lat]]);
        routes.push({ type: 'Feature', properties: { color: dayColor(d.number), day: d.number, chapter: chapterOfDay(d.number) ? chapterColor(chapterOfDay(d.number)!.index) : dayColor(d.number) }, geometry: { type: 'LineString', coordinates } });
      }
    }
    const visible = Object.values(trip.places).filter((p) => p.status !== 'rejected');
    const stays = Object.values(trip.stays).filter((s) => s.status !== 'rejected');
    // The skeleton: one marker per base, labelled with the days spent there. A base is a spot
    // on the map, so two spellings of the same town share one marker.
    const byName = new Map<string, { id: string; name: string; lat: number; lng: number; days: number[] }>();
    const order: { lat: number; lng: number }[] = [];
    for (const d of trip.days) {
      const b = d.base;
      if (b?.lat == null || b.lng == null) continue;
      const at = { lat: b.lat, lng: b.lng };
      const entry =
        [...byName.values()].find((e) => haversineKm(e, at) <= 3) ??
        { id: `base:${b.lat.toFixed(3)},${b.lng.toFixed(3)}`, name: b.name, ...at, days: [] };
      entry.days.push(d.number);
      byName.set(entry.id, entry);
      if (order[order.length - 1] !== entry) order.push(entry);
    }
    const both = tripEnds(trip);
    const airports = [both.start, both.end].flatMap((e) => (e?.lat != null && e.lng != null ? [{ ...e, lat: e.lat, lng: e.lng }] : []));
    // One airport both ways is one label, not two on top of each other.
    const same = airports.length === 2 && haversineKm(airports[0], airports[1]) <= 3;
    const ends = same ? [{ ...airports[0], kind: 'both' as const, label: both.start!.road ? 'יציאה וחזרה' : 'נחיתה והמראה' }] : airports;
    // The way through the bases, and how far around each one still counts as "there".
    const path = order.length > 1 ? [...airports.filter((e) => e.kind === 'arrival'), ...order, ...airports.filter((e) => e.kind === 'departure')] : order;
    const early = trip.stage === 'frame' || trip.stage === 'skeleton' || trip.stage === 'lodging';
    const skeleton = {
      line: early && path.length > 1 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: path.map((p) => [p.lng, p.lat]) } }] : [],
      reach: early
        ? [...byName.values()].map((b) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [circle(b.lat, b.lng, baseReachKm(trip, b.days))] } }))
        : [],
    };
    const bases = [...byName.values()];
    // Until the plan has anything of its own, the map shows where the destination is.
    const spots =
      visible.length || stays.length || bases.length
        ? []
        : trip.destinationSpots.map((s, i) => ({ id: `dest:${i}:${s.name}`, name: s.name, lat: s.lat, lng: s.lng }));
    // Everything that gets a marker: places, stays, bases and destination spots.
    const pinned: { id: string; lat: number; lng: number }[] = [...visible, ...stays, ...bases, ...ends, ...spots];
    return { visible, stays, bases, ends, skeleton, spots, pinned, stopInfo, routes };
  }, [trip, roadsTick]);

  // --- Create the map once ---------------------------------------------------
  useEffect(() => {
    const map = new maplibregl.Map({
      container: containerRef.current!,
      style: styleUrl(drawnStyle.current),
      ...HOME,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    mapRef.current = map;

    // Runs for the first drawing and again after every change of map style, which wipes our layers.
    map.on('style.load', () => {
      hebrewLabels(map);
      if (drawnStyle.current === 'liberty') quietRoads(map);

      const empty = { type: 'FeatureCollection' as const, features: [] };
      map.addSource('reach', { type: 'geojson', data: empty });
      map.addLayer({ id: 'reach-fill', type: 'fill', source: 'reach', paint: { 'fill-color': '#0e8a7d', 'fill-opacity': 0.07 } });
      map.addLayer({ id: 'reach-line', type: 'line', source: 'reach', paint: { 'line-color': '#0e8a7d', 'line-width': 1.2, 'line-opacity': 0.45, 'line-dasharray': [3, 3] } });
      // Areas to look for lodging in: the boundary of a quarter, or a box the user framed.
      map.addSource('areas', { type: 'geojson', data: empty });
      map.addLayer({ id: 'areas-fill', type: 'fill', source: 'areas', paint: { 'fill-color': '#7d55cc', 'fill-opacity': ['case', ['get', 'chosen'], 0.16, 0.06] } });
      map.addLayer({
        id: 'areas-line',
        type: 'line',
        source: 'areas',
        paint: { 'line-color': '#7d55cc', 'line-width': ['case', ['get', 'chosen'], 2.4, 1.3], 'line-opacity': ['case', ['get', 'chosen'], 0.95, 0.6] },
      });
      map.addSource('draw', { type: 'geojson', data: empty });
      map.addLayer({ id: 'draw-fill', type: 'fill', source: 'draw', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#0e8a7d', 'fill-opacity': 0.14 } });
      map.addLayer({ id: 'draw-line', type: 'line', source: 'draw', filter: ['!=', ['geometry-type'], 'Point'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0b7167', 'line-width': 2.4 } });
      map.addLayer({ id: 'draw-corner', type: 'circle', source: 'draw', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5.5, 'circle-color': '#ffffff', 'circle-stroke-color': '#0b7167', 'circle-stroke-width': 2.5 } });
      map.addSource('chapter-shapes', { type: 'geojson', data: empty });
      map.addLayer({ id: 'chapter-fill', type: 'fill', source: 'chapter-shapes', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.13 } });
      map.addLayer({ id: 'chapter-outline', type: 'line', source: 'chapter-shapes', filter: ['==', ['geometry-type'], 'Polygon'], layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 2.2, 'line-opacity': 0.75 } });
      map.addLayer({ id: 'chapter-link', type: 'line', source: 'chapter-shapes', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'butt' }, paint: { 'line-color': '#1b2430', 'line-width': 2.6, 'line-opacity': 0.75, 'line-dasharray': [2.4, 1.8] } });
      map.addSource('skeleton', { type: 'geojson', data: empty });
      map.addLayer({
        id: 'skeleton-line',
        type: 'line',
        source: 'skeleton',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#1b2430', 'line-width': 2.2, 'line-opacity': 0.55, 'line-dasharray': [1, 2.2] },
      });
      map.addSource('routes', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: 'routes-casing',
        type: 'line',
        source: 'routes',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 6, 'line-opacity': ['case', ['boolean', ['get', 'quiet'], false], 0, 0.9] },
      });
      map.addLayer({
        id: 'routes-line',
        type: 'line',
        source: 'routes',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['case', ['boolean', ['get', 'quiet'], false], 1.6, 3.2],
          'line-opacity': ['case', ['boolean', ['get', 'quiet'], false], 0.4, 1],
          'line-dasharray': [0.2, 2],
        },
      });
      map.addSource('walk', { type: 'geojson', data: empty });
      map.addLayer({ id: 'walk-fill', type: 'fill', source: 'walk', paint: { 'fill-color': '#d9822b', 'fill-opacity': 0.07 } });
      map.addLayer({ id: 'walk-line', type: 'line', source: 'walk', paint: { 'line-color': '#d9822b', 'line-width': 1.6, 'line-opacity': 0.7, 'line-dasharray': [2, 2] } });
      map.addSource('jewish', { type: 'geojson', data: empty });
      map.addLayer({
        id: 'jewish-dot',
        type: 'circle',
        source: 'jewish',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'kind'], 'chabad'], 8, 6],
          'circle-color': ['case', ['==', ['get', 'kind'], 'chabad'], '#e0a216', '#1f4e8c'],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
        },
      });
      setReady(true);
      setSkin((n) => n + 1);
    });

    map.on('click', () => setSelected(null));

    const observer = new ResizeObserver(() => map.resize());
    observer.observe(containerRef.current!);

    return () => {
      observer.disconnect();
      markersRef.current.clear();
      mapRef.current = null;
      map.remove();
    };
  }, [setSelected]);

  // --- The traveller's own position: a blue dot, only while they have it switched on --------
  const myPos = useApp((s) => s.live.pos);
  const onTrip = useApp((s) => s.tripMode !== null);
  // --- "What is around me" on the trip screen: a small round sign per place of each open layer -------------
  const nearAt = useApp((s) => s.nearbyAt);
  const nearShown = useShownNearby(onTrip ? nearAt : null);
  const nearSel = useApp((s) => s.nearbySel);
  const nearMarks = useRef(new Map<string, maplibregl.Marker>());
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const want = new Map(nearShown.slice(0, 80).map((i) => [i.id, i]));
    for (const [id, m] of nearMarks.current) {
      if (!want.has(id)) {
        m.remove();
        nearMarks.current.delete(id);
      }
    }
    for (const [id, i] of want) {
      const def = layerOf(i.layer)!;
      const old = nearMarks.current.get(id);
      const ring = nearSel === id ? '0 0 0 4px rgba(27,36,48,.85)' : '0 1px 4px rgba(0,0,0,.35)';
      if (old) {
        (old.getElement() as HTMLElement).style.boxShadow = ring;
        continue;
      }
      const el = document.createElement('button');
      el.type = 'button';
      el.title = i.name;
      el.setAttribute('aria-label', i.name);
      el.textContent = def.emoji;
      el.style.cssText = `width:30px;height:30px;border-radius:50%;background:#fff;border:2.5px solid ${def.color};font-size:15px;line-height:1;display:grid;place-items:center;cursor:pointer;padding:0;box-shadow:${ring}`;
      el.onclick = (ev) => {
        ev.stopPropagation();
        useApp.getState().setNearbySel(i.id);
      };
      nearMarks.current.set(id, new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([i.lng, i.lat]).addTo(map));
    }
  }, [nearShown, nearSel, ready]);
  useEffect(() => {
    if (onTrip) return;
    for (const m of nearMarks.current.values()) m.remove();
    nearMarks.current.clear();
  }, [onTrip]);
  const meRef = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (!myPos) {
      meRef.current?.remove();
      meRef.current = null;
      return;
    }
    if (!meRef.current) {
      const el = document.createElement('div');
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', 'המיקום שלי');
      el.style.cssText = 'width:18px;height:18px;border-radius:50%;background:#1d6fe8;border:3px solid #fff;box-shadow:0 0 0 6px rgba(29,111,232,.25),0 2px 6px rgba(0,0,0,.35);z-index:5';
      meRef.current = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([myPos.lng, myPos.lat]).addTo(map);
    } else meRef.current.setLngLat([myPos.lng, myPos.lat]);
  }, [myPos, ready]);

  // --- Map style ---------------------------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || drawnStyle.current === mapStyle) return;
    drawnStyle.current = mapStyle;
    map.setStyle(styleUrl(mapStyle), { diff: false });
  }, [mapStyle]);

  // --- One day in focus: its stops are numbered pins, and the other days step back to small dots
  const planDays = trip.days.filter((d) => d.stops.length).map((d) => d.number);
  // The days picked on purpose: none while everything (or the whole open chapter) shows.
  const poolDays = openChapter ? openChapter.days : planDays;
  const pickedDays = shownDays && shownDays.filter((d) => poolDays.includes(d)).length < poolDays.length ? shownDays.filter((d) => poolDays.includes(d)) : [];
  // The days in focus: one, or several picked together. None: the whole trip.
  const focusSet = shownDays?.length === 1 ? (trip.days.some((d) => d.number === shownDays[0]) ? [shownDays[0]] : []) : pickedDays;
  const inFocus = (d: number | undefined) => d !== undefined && focusSet.includes(d);
  // Each stage shows what it deals with; the rest would only cover it.
  const planning = trip.stage === 'attractions' || trip.stage === 'summary';
  const suggestionsOn = on('suggestions') && trip.stage === 'attractions';
  // Once a night has its place, the areas that were offered for it are history.
  const closedNights = new Set(stays.filter((s) => s.booked && s.status === 'in_trip').flatMap((s) => s.nights));
  const stayOn = (s: Stay) => on('lodging') && (s.status === 'in_trip' || (trip.stage === 'lodging' && s.nights.some((n) => !closedNights.has(n))));
  // One base that already has stops around it says nothing new, and its label would sit on top of them.
  const basesOn = on('bases') && (bases.length > 1 || (!planning && !planDays.length));

  // --- The chapters seen together: a dashed link between neighbours with the way of travel on it
  const showShapes = Boolean(chapters && !openChapter && focusSet.length === 0);
  // A stop on the road, far from every base: alone on the map, its number says little, so it carries its name.
  const wayStops = useMemo(() => {
    const bases = trip.days.flatMap((d) => (d.base && d.base.lat !== null && d.base.lng !== null ? [{ lat: d.base.lat, lng: d.base.lng }] : []));
    const ids = new Set<string>();
    const stops = trip.days.flatMap((d) => d.stops.map((id) => trip.places[id]).filter(Boolean));
    // Alone: no base near it, and no other stop either, or the names would pile up on one another.
    if (bases.length) for (const p of stops) if (bases.every((b) => haversineKm(b, p) > 40) && stops.every((q) => q.id === p.id || haversineKm(q, p) > 25)) ids.add(p.id);
    return ids;
  }, [trip.days, trip.places]);
  const manyBases = useMemo(() => new Set(trip.days.map((d) => d.base?.name).filter(Boolean)).size > 1, [trip.days]);
  // The shape round each chapter is an extra, closed until asked for.
  const [areasOn, setAreasOn] = useState(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const source = map.getSource('chapter-shapes') as maplibregl.GeoJSONSource | undefined;
    const marks: maplibregl.Marker[] = [];
    if (!showShapes || !chapters) {
      source?.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    const features: unknown[] = [];
    type P = { lat: number; lng: number };
    const hullOf = (pts: P[]) => {
      // A rounded shape: each point is a small circle, and the shape is the hull of all of them.
      const around = pts.flatMap((p) => Array.from({ length: 12 }, (_, i) => ({ lat: p.lat + 0.55 * Math.sin((i / 12) * 2 * Math.PI), lng: p.lng + (0.55 * Math.cos((i / 12) * 2 * Math.PI)) / Math.max(0.3, Math.cos((p.lat * Math.PI) / 180)) })));
      const sorted = [...around].sort((a, b) => a.lng - b.lng || a.lat - b.lat);
      const cross = (o: P, a: P, b: P) => (a.lng - o.lng) * (b.lat - o.lat) - (a.lat - o.lat) * (b.lng - o.lng);
      const half = (list: P[]) => {
        const out: P[] = [];
        for (const p of list) {
          while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
          out.push(p);
        }
        return out;
      };
      const lower = half(sorted);
      const upper = half([...sorted].reverse());
      return [...lower.slice(0, -1), ...upper.slice(0, -1)];
    };
    if (areasOn)
      chapters.forEach((c, i) => {
        const pts: P[] = [];
        for (const l of c.legs) if (l.base?.lat != null && l.base.lng != null) pts.push({ lat: l.base.lat, lng: l.base.lng });
        for (const d of trip.days.filter((d) => c.days.includes(d.number))) for (const id of d.stops) { const p = trip.places[id]; if (p && !p.approximate) pts.push({ lat: p.lat, lng: p.lng }); }
        if (!pts.length) return;
        const ring = hullOf(pts);
        features.push({ type: 'Feature', properties: { color: chapterColor(c.index) }, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]].map((p) => [p.lng, p.lat])] } });
        const mid = { lat: pts.reduce((n, p) => n + p.lat, 0) / pts.length, lng: pts.reduce((n, p) => n + p.lng, 0) / pts.length };
        const el = document.createElement('div');
        el.className = 'pointer-events-none whitespace-nowrap rounded-full px-2.5 py-1 text-[12.5px] font-bold text-white shadow-card';
        el.style.background = chapterColor(c.index);
        el.textContent = `${c.index + 1} · ${c.name}`;
        marks.push(new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([mid.lng, mid.lat]).addTo(map));
      });
    // The way from one chapter to the next (the dashed line and its car) belongs to the "bases and skeleton" layer.
    if (on('bases')) chapters.slice(1).forEach((c, k) => {
      const leg = c.legs[0];
      const before = chapters[k].legs[chapters[k].legs.length - 1];
      const from = before.base;
      const to = leg.base;
      if (from?.lat == null || from.lng == null || to?.lat == null || to.lng == null) return;
      const a = { lat: from.lat, lng: from.lng };
      const b = { lat: to.lat, lng: to.lng };
      features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[a.lng, a.lat], [b.lng, b.lat]] } });
      const way = leg.travel?.air ? '✈️' : rideOn(trip, leg.id) === 'public' ? '🚌' : '🚗';
      const el = document.createElement('div');
      el.className = 'pointer-events-none grid h-8 w-8 place-items-center rounded-full bg-white text-[17px] shadow-card ring-1 ring-sand-300';
      el.textContent = way;
      el.title = leg.travel ? `${leg.travel.km} ק״מ` : '';
      marks.push(new maplibregl.Marker({ element: el }).setLngLat([(a.lng + b.lng) / 2, (a.lat + b.lat) / 2]).addTo(map));
    });
    source?.setData({ type: 'FeatureCollection', features } as never);
    return () => marks.forEach((m) => m.remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, skin, showShapes, areasOn, trip, hiddenKey]);

  // --- Routes ----------------------------------------------------------------
  useEffect(() => {
    if (!ready) return;
    const source = mapRef.current?.getSource('routes') as maplibregl.GeoJSONSource | undefined;
    source?.setData({ type: 'FeatureCollection', features: !on('routes') ? [] : routes.filter((r) => planning || inFocus(r.properties.day)).map((r) => ({ ...r, properties: { ...r.properties, quiet: focusSet.length > 0 && !inFocus(r.properties.day) } })) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, skin, routes, focusSet.join(','), planning, hiddenKey]);
  useEffect(() => {
    if (!ready) return;
    const set = (id: string, features: unknown[]) =>
      (mapRef.current?.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features } as never);
    set('skeleton', on('bases') ? skeleton.line : []);
    set('reach', on('bases') ? skeleton.reach : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, skin, skeleton, hiddenKey]);

  // --- Shabbat walking range: a circle around where Shabbat is spent
  const walkCircles = useMemo(() => {
    if (!trip.observance.shabbat && !trip.observance.holidays) return [];
    const seen = new Set<string>();
    const out: unknown[] = [];
    for (const d of trip.days) {
      const plan = dayPlan(trip, d.number);
      const at = plan.rest?.resting ? plan.start ?? plan.end : null;
      if (at?.lat == null || at.lng == null) continue;
      const key = `${at.lat.toFixed(2)},${at.lng.toFixed(2)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circle(at.lat, at.lng, trip.observance.walkKm)] } });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip, roadsTick]);
  useEffect(() => {
    if (!ready) return;
    (mapRef.current?.getSource('walk') as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: on('walk') ? walkCircles : [] } as never);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, skin, walkCircles, hiddenKey]);

  // --- Synagogues and Chabad houses
  // Choosing lodging for someone who keeps Shabbat is when they matter, so they appear on their own then.
  const keepsRest = trip.observance.shabbat || trip.observance.holidays;
  const jewishOn = jewishPick ?? (trip.stage === 'lodging' && keepsRest);
  useEffect(() => {
    const map = mapRef.current;
    const source = () => map?.getSource('jewish') as maplibregl.GeoJSONSource | undefined;
    if (!ready || !map) return;
    if (!jewishOn) {
      source()?.setData({ type: 'FeatureCollection', features: [] });
      setJewishNote('');
      setJewishCount(null);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let latest = 0;
    const load = async () => {
      const mine = ++latest;
      const b = map.getBounds();
      const box = { south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() };
      if (box.north - box.south > 0.6 || box.east - box.west > 0.8) {
        source()?.setData({ type: 'FeatureCollection', features: [] });
        setJewishCount(null);
        return setJewishNote('התקרבו למפה כדי לראות בתי כנסת וחב״ד.');
      }
      setJewishNote('מחפש בתי כנסת וחב״ד…');
      try {
        const q = new URLSearchParams(Object.entries(box).map(([k, v]) => [k, v.toFixed(4)]));
        const res = await fetch(`/api/jewish?${q}`);
        if (!res.ok) throw new Error(String(res.status));
        const { sites, partial, asOf } = (await res.json()) as { partial: boolean; asOf?: string; sites: { id: string; name: string; lat: number; lng: number; kind: 'synagogue' | 'chabad' }[] };
        if (mine !== latest) return;
        source()?.setData({
          type: 'FeatureCollection',
          features: sites.map((x) => ({ type: 'Feature', properties: { name: x.name, kind: x.kind }, geometry: { type: 'Point', coordinates: [x.lng, x.lat] } })),
        } as never);
        setJewishCount({ synagogue: sites.filter((x) => x.kind === 'synagogue').length, chabad: sites.filter((x) => x.kind === 'chabad').length });
        setJewishAsOf(asOf ?? '');
        setJewishNote(partial ? 'שירות המפות המלא עמוס כרגע, וזו רשימה חלקית (רק המקומות המוכרים ביותר). נסו שוב בעוד כמה דקות.' : sites.length ? '' : 'לא נמצאו במפה של OpenStreetMap באזור הזה. ייתכן שהמפה חסרה, כדאי לבדוק גם בחיפוש רגיל.');
      } catch {
        if (mine === latest) setJewishNote('לא הצלחתי לטעון עכשיו. נסו שוב בעוד רגע.');
      }
    };
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 700);
    };
    soon();
    map.on('moveend', soon);
    const popup = new maplibregl.Popup({ closeButton: false, offset: 10 });
    const over = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) return;
      map.getCanvas().style.cursor = 'pointer';
      const box = document.createElement('div');
      box.dir = 'rtl';
      box.style.cssText = 'font:600 13px Heebo,system-ui,sans-serif;color:#1b2430';
      box.textContent = `${f.properties?.kind === 'chabad' ? 'בית חב״ד' : 'בית כנסת'} · ${f.properties?.name ?? ''}`;
      popup.setLngLat((f.geometry as unknown as { coordinates: [number, number] }).coordinates).setDOMContent(box).addTo(map);
    };
    const out = () => {
      map.getCanvas().style.cursor = '';
      popup.remove();
    };
    map.on('mouseenter', 'jewish-dot', over);
    map.on('mouseleave', 'jewish-dot', out);
    return () => {
      clearTimeout(timer);
      latest++;
      map.off('moveend', soon);
      map.off('mouseenter', 'jewish-dot', over);
      map.off('mouseleave', 'jewish-dot', out);
      popup.remove();
    };
  }, [ready, skin, jewishOn, jewishTry]);

  // --- Lodging areas: boundaries are looked up once per area and drawn while the lodging stage is open
  const areaStays = trip.stage === 'lodging' ? stays.filter((s) => !s.booked) : [];
  const areaKey = areaStays.map((s) => `${s.id}:${s.status}:${s.bounds ? 'box' : ''}`).join();
  useEffect(() => {
    for (const s of areaStays) {
      if (s.bounds || s.approximate || s.id in outlines) continue;
      void fetchOutline(s).then((g) => useApp.setState((st) => (s.id in st.outlines ? st : { outlines: { ...st.outlines, [s.id]: g } })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaKey]);
  useEffect(() => {
    if (!ready) return;
    const features = (on('lodging') ? areaStays : []).flatMap((s) => {
      const b = s.bounds;
      const geometry = s.shape
        ? { type: 'Polygon', coordinates: [[...s.shape, s.shape[0]]] }
        : b
          ? { type: 'Polygon', coordinates: [[[b.west, b.south], [b.east, b.south], [b.east, b.north], [b.west, b.north], [b.west, b.south]]] }
          : outlines[s.id];
      return geometry ? [{ type: 'Feature', properties: { chosen: s.status === 'in_trip' }, geometry }] : [];
    });
    (mapRef.current?.getSource('areas') as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features } as never);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, skin, areaKey, outlines, hiddenKey]);

  // "Search in what the map shows": the view itself becomes the area of the open lodging slot.
  const slots = trip.stage === 'lodging' ? lodgingSlots(trip) : [];
  const slot = slots.find((s) => s.nights.includes(focusNight ?? -1)) ?? null;
  const canFrame = Boolean(slot?.base && (slot.status === 'open' || slot.status === 'area'));
  /** The drawn shape becomes the area of the open lodging slot. Returns false when it cannot. */
  const frameArea = (shape: number[][]): boolean => {
    if (!slot?.base) return false;
    const box = shapeBox(shape);
    const bounds = { north: box.north, south: box.south, east: box.east, west: box.west };
    if (haversineKm({ lat: bounds.south, lng: bounds.west }, { lat: bounds.north, lng: bounds.east }) > 40) {
      setDrawNote('האזור גדול מדי לחיפוש לינה. סמנו רק את החלק שבו רוצים לישון.');
      return false;
    }
    const { dispatch } = useApp.getState();
    // One framed area per slot: a new frame replaces the previous one.
    const old = Object.values(trip.stays).filter((s) => s.bounds && !s.booked && s.status !== 'rejected' && s.nights.some((n) => slot.nights.includes(n)));
    if (old.length) dispatch({ type: 'dismiss_stay', stayIds: old.map((s) => s.id) });
    const stay: Stay = {
      id: `s_${Math.random().toString(36).slice(2, 10)}`,
      name: 'האזור שסימנתם',
      searchArea: slot.base.searchArea,
      style: briefFor(trip, slot.id)?.styles[0] ?? 'apartment',
      budget: null,
      description: 'אזור שסימנתם במפה. Airbnb נפתח במסגרת שסביבו, ו-Booking סביב המרכז שלו.',
      nights: slot.nights,
      lat: (bounds.north + bounds.south) / 2,
      lng: (bounds.east + bounds.west) / 2,
      imageUrl: null,
      status: 'suggested',
      bounds,
      shape,
      custom: true,
    };
    dispatch({ type: 'show_stays', stays: [stay], replace: false });
    dispatch({ type: 'choose_stay', stayId: stay.id, nights: slot.nights });
    // Keep looking at what was just framed.
    dispatch({ type: 'focus_map', points: [{ lat: bounds.north, lng: bounds.east }, { lat: bounds.south, lng: bounds.west }] });
    return true;
  };

  // --- Drawing an area ---------------------------------------------------------
  const drawData = (pts: number[][], cursor?: number[]) => {
    const all = cursor ? [...pts, cursor] : pts;
    const features: unknown[] = pts.map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } }));
    // Two corners make a line; from the third on, the shape closes itself.
    if (all.length >= 3) features.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...all, all[0]]] } });
    else if (all.length === 2) features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: all } });
    return { type: 'FeatureCollection', features } as never;
  };
  const drawSource = () => mapRef.current?.getSource('draw') as maplibregl.GeoJSONSource | undefined;
  finishRef.current = () => {
    const shape = cornersRef.current;
    const { drawing: now, stopDrawing, dispatch, send, openAttractionsForm } = useApp.getState();
    if (!now) return;
    if (shape.length < 3) return setDrawNote('צריך לפחות שלוש נקודות כדי לסגור אזור.');
    if (now.purpose === 'lodging') {
      if (!frameArea(shape)) return;
    } else {
      if (shapeBox(shape).radiusKm > 120) return setDrawNote('האזור גדול מדי. סמנו אזור קטן יותר.');
      dispatch({ type: 'set_search_area', shape });
      const ask = 'הצע לי מקומות בתוך האזור שסימנתי במפה.';
      if (useApp.getState().trip.attractionsBrief) void send(ask);
      else openAttractionsForm(ask);
    }
    stopDrawing();
  };
  useEffect(() => {
    const map = mapRef.current;
    setCorners([]);
    setDrawNote('');
    if (!map || !ready || !drawing) return;
    map.doubleClickZoom.disable();
    map.getCanvas().style.cursor = 'crosshair';
    const onClick = (e: maplibregl.MapMouseEvent) => {
      // The second click of a double click lands on the corner just placed: it is not another corner.
      const last = cornersRef.current[cornersRef.current.length - 1];
      if (last) {
        const at = map.project(last as [number, number]);
        if (Math.hypot(at.x - e.point.x, at.y - e.point.y) < 8) return;
      }
      setDrawNote('');
      setCorners((c) => [...c, [e.lngLat.lng, e.lngLat.lat]]);
    };
    const onDouble = (e: maplibregl.MapMouseEvent) => {
      e.preventDefault();
      finishRef.current();
    };
    const onMove = (e: maplibregl.MapMouseEvent) => drawSource()?.setData(drawData(cornersRef.current, [e.lngLat.lng, e.lngLat.lat]));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') useApp.getState().stopDrawing();
      else if (e.key === 'Enter') finishRef.current();
      else if (e.key === 'Backspace') setCorners((c) => c.slice(0, -1));
    };
    map.on('click', onClick);
    map.on('dblclick', onDouble);
    map.on('mousemove', onMove);
    window.addEventListener('keydown', onKey);
    return () => {
      map.off('click', onClick);
      map.off('dblclick', onDouble);
      map.off('mousemove', onMove);
      window.removeEventListener('keydown', onKey);
      map.doubleClickZoom.enable();
      map.getCanvas().style.cursor = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, drawing]);
  // What the drawing layer shows: the shape in the making, or the area places are looked for in.
  const zone = trip.stage === 'attractions' ? trip.searchArea : null;
  useEffect(() => {
    if (!ready) return;
    drawSource()?.setData(drawing ? drawData(corners) : zone ? ({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...zone, zone[0]]] } }] } as never) : ({ type: 'FeatureCollection', features: [] } as never));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, skin, drawing, corners, zone]);

  // --- Markers: one DOM element per place, rendered by React through a portal --
  const elementFor = (id: string) => {
    let entry = markersRef.current.get(id);
    if (!entry) {
      entry = { el: document.createElement('div'), marker: null };
      markersRef.current.set(id, entry);
    }
    return entry.el;
  };

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const alive = new Set(pinned.map((p) => p.id));
    for (const [id, entry] of markersRef.current) {
      if (!alive.has(id)) {
        entry.marker?.remove();
        markersRef.current.delete(id);
      }
    }
    for (const p of pinned) {
      const entry = markersRef.current.get(p.id);
      if (!entry) continue;
      if (!entry.marker) {
        // Base labels sit just under their point, so pins standing on the same town stay readable.
        const anchor = p.id.startsWith('base:') ? 'top' : p.id.startsWith('dest:') || p.id.startsWith('end:') ? 'center' : 'bottom';
        const marker = new maplibregl.Marker({ element: entry.el, anchor }).setLngLat([p.lng, p.lat]).addTo(map);
        // A place the user closed can be dragged to where it really is.
        marker.on('dragend', () => {
          const { lat, lng } = marker.getLngLat();
          useApp.getState().dispatch({ type: 'update_stay', stayId: p.id, patch: { lat, lng, approximate: false, streetLevel: false } });
        });
        entry.marker = marker;
      } else {
        entry.marker.setLngLat([p.lng, p.lat]);
      }
      const stay = trip.stays[p.id];
      // A pin moves only while the user asked to move it: a stray drag must not change the plan.
      entry.marker.setDraggable(Boolean(stay && movingStay?.id === p.id));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, pinned, trip.stays, movingStay?.id]);

  // The pin being moved left the plan: nothing to move any more.
  useEffect(() => {
    if (movingStay && !trip.stays[movingStay.id]) useApp.getState().endMoveStay();
  }, [movingStay, trip.stays]);

  // Raise the pin the user is looking at.
  useEffect(() => {
    for (const [id, entry] of markersRef.current) {
      entry.el.style.zIndex = id === selectedId || id === hoveredId ? '30' : inFocus(stopInfo.get(id)?.day) ? '20' : trip.stays[id] ? '15' : id.startsWith('base:') ? '5' : '10';
    }
  }, [hoveredId, selectedId, stopInfo, pinned, focusSet.join(','), trip.stays]);

  // --- Pins that stand on each other ---------------------------------------------
  // From afar they are gathered into one mark that says how many they are and of which days; from near, or when
  // they are only two or three, each is nudged aside a little and keeps its own colour and number.
  const crowdRef = useRef(new Map<string, maplibregl.Marker>());
  const [crowded, setCrowded] = useState(false);
  const stopsShown = on('stops');
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    let frame = 0;
    const lay = () => {
      frame = 0;
      const zoom = map.getZoom();
      const taking: { id: string; x: number; y: number; lat: number; lng: number; day: number | null }[] = [];
      for (const p of visible) {
        const entry = markersRef.current.get(p.id);
        if (!entry?.marker) continue;
        const day = stopInfo.get(p.id)?.day ?? null;
        const drawn = selectedId === p.id || (day !== null ? stopsShown : suggestionsOn);
        // The days that stepped back are small on purpose: they are left as they are.
        const back = focusSet.length > 0 && day !== null && !focusSet.includes(day);
        entry.el.classList.remove('pin-gathered');
        if (!drawn || back) {
          entry.marker.setOffset([0, 0]);
          continue;
        }
        const at = map.project([p.lng, p.lat]);
        taking.push({ id: p.id, x: at.x, y: at.y, lat: p.lat, lng: p.lng, day });
      }
      const groups: (typeof taking)[] = [];
      const taken = new Set<string>();
      for (const a of taking) {
        if (taken.has(a.id)) continue;
        const group = taking.filter((b) => !taken.has(b.id) && Math.hypot(a.x - b.x, a.y - b.y) < 21);
        group.forEach((b) => taken.add(b.id));
        groups.push(group);
      }
      const bubbles = new Map<string, typeof taking>();
      for (const group of groups) {
        const n = group.length;
        const apart = n > 1 && ((n <= 3 && zoom >= 10.5) || (n <= 6 && zoom >= 14) || zoom >= 16);
        if (n === 1 || apart) {
          const cx = group.reduce((t, g) => t + g.x, 0) / n;
          const cy = group.reduce((t, g) => t + g.y, 0) / n;
          // Neighbours on the ring stand a little more than a dot apart.
          const r = n === 1 ? 0 : 12.5 / Math.sin(Math.PI / n);
          // Kept in the order they stand in, so a nudge does not make two pins cross.
          const order = [...group].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx) || a.id.localeCompare(b.id));
          order.forEach((g, i) => {
            const angle = n === 2 ? i * Math.PI : -Math.PI / 2 + (i * 2 * Math.PI) / n;
            markersRef.current.get(g.id)!.marker!.setOffset(n === 1 ? [0, 0] : [Math.round(cx + r * Math.cos(angle) - g.x), Math.round(cy + r * Math.sin(angle) - g.y)]);
          });
          continue;
        }
        // The one being looked at stays itself; the rest are gathered.
        const rest = group.filter((g) => g.id !== selectedId && g.id !== hoveredId);
        group.forEach((g) => markersRef.current.get(g.id)!.marker!.setOffset([0, 0]));
        if (rest.length < 2) continue;
        rest.forEach((g) => markersRef.current.get(g.id)!.el.classList.add('pin-gathered'));
        bubbles.set(rest.map((g) => g.id).sort().join('|'), rest);
      }
      for (const [key, marker] of crowdRef.current) {
        if (bubbles.has(key)) continue;
        marker.remove();
        crowdRef.current.delete(key);
      }
      for (const [key, members] of bubbles) {
        if (crowdRef.current.has(key)) continue;
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'pin-crowd';
        // The ring is shared out by the days of the places inside; a place still waiting to be chosen is grey.
        const shares = new Map<string, number>();
        for (const m of members) shares.set(m.day === null ? '#8b95a1' : dayColor(m.day), (shares.get(m.day === null ? '#8b95a1' : dayColor(m.day)) ?? 0) + 1);
        let from = 0;
        const parts = [...shares].map(([color, count]) => {
          const to = from + (count / members.length) * 360;
          const part = `${color} ${from}deg ${to}deg`;
          from = to;
          return part;
        });
        el.style.background = `conic-gradient(${parts.join(', ')})`;
        const days = [...new Set(members.map((m) => m.day).filter((d): d is number => d !== null))].sort((a, b) => a - b);
        el.title = `${members.length} מקומות קרובים${days.length ? ` · ${days.length === 1 ? `יום ${days[0]}` : `ימים ${days.join(', ')}`}` : ''}. לחיצה מקרבת`;
        el.setAttribute('aria-label', el.title);
        el.innerHTML = `<span>${members.length}</span>`;
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          held.current = true;
          const bounds = new maplibregl.LngLatBounds();
          members.forEach((m) => bounds.extend([m.lng, m.lat]));
          map.fitBounds(bounds, { padding: 90, maxZoom: 16.5, duration: 700 });
        });
        const lat = members.reduce((t, m) => t + m.lat, 0) / members.length;
        const lng = members.reduce((t, m) => t + m.lng, 0) / members.length;
        crowdRef.current.set(key, new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([lng, lat]).addTo(map));
      }
      setCrowded(bubbles.size > 0);
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(lay);
    };
    lay();
    map.on('zoom', soon);
    return () => {
      map.off('zoom', soon);
      if (frame) cancelAnimationFrame(frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, pinned, stopInfo, selectedId, hoveredId, focusSet.join(','), stopsShown, suggestionsOn]);

  // --- Camera ------------------------------------------------------------------
  const fit = (points: { lat: number; lng: number }[], singleZoom = 11.5) => {
    const map = mapRef.current;
    if (!map || !points.length) return;
    if (points.length === 1) {
      map.flyTo({ center: [points[0].lng, points[0].lat], zoom: singleZoom, duration: 1100 });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    for (const p of points) bounds.extend([p.lng, p.lat]);
    map.fitBounds(bounds, { padding: { top: 125, bottom: 60, left: 70, right: 60 }, maxZoom: 14.5, duration: 900 });
  };

  // What the map looks at: the trip itself. The airport is left out, or the city would shrink to make room for it;
  // when it is out of view, an arrow on the edge says where it is. The skeleton is about the whole way, so there it is in.
  const ofDay = (d: number) => {
    const plan = dayPlan(trip, d);
    const sides = [plan.start, plan.end].flatMap((p) => (p && p.kind !== 'arrival' && p.kind !== 'departure' ? [{ lat: p.lat, lng: p.lng }] : []));
    return [...plan.stops, ...sides].map(({ lat, lng }) => ({ lat, lng }));
  };
  const focusPoints = focusSet.flatMap(ofDay);
  const scene = focusPoints.length
    ? focusPoints
    : [...visible.filter((p) => stopInfo.has(p.id) || suggestionsOn), ...stays.filter(stayOn), ...bases, ...spots, ...(trip.stage === 'skeleton' ? ends : [])].map(({ lat, lng }) => ({ lat, lng }));
  const looked = scene.length ? scene : ends.map(({ lat, lng }) => ({ lat, lng }));
  const sceneKey = `${focusSet.join(',')}|${looked.map((p) => `${p.lat},${p.lng}`).sort().join('|')}`;
  const look = () => {
    // A destination is a region, not a spot: keep its surroundings in view.
    if (looked.length) fit(looked, spots.length ? 7.5 : undefined);
    else mapRef.current?.flyTo({ ...HOME, duration: 900 });
  };
  // Once the user moved the map, or asked for one place on it, it stays where they put it until the scene changes.
  const held = useRef(false);
  useEffect(() => {
    if (!ready) return;
    held.current = false;
    look();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, sceneKey]);
  // The frame changes its shape between stages, and with the panel under it: look again once it has settled.
  const lookAgain = useRef(look);
  lookAgain.current = look;
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    let t = 0;
    let size = '';
    const observer = new ResizeObserver(([entry]) => {
      const now = `${Math.round(entry.contentRect.width / 24)}x${Math.round(entry.contentRect.height / 24)}`;
      const first = !size;
      if (now === size) return;
      size = now;
      if (first) return;
      window.clearTimeout(t);
      t = window.setTimeout(() => !held.current && lookAgain.current(), 180);
    });
    observer.observe(map.getContainer());
    const hold = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) held.current = true;
    };
    map.on('movestart', hold);
    return () => {
      window.clearTimeout(t);
      observer.disconnect();
      map.off('movestart', hold);
    };
  }, [ready]);
  useEffect(() => {
    if (!ready || !focus) return;
    held.current = true;
    fit(focus.points);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, focus?.nonce]);

  // The summary is about the whole trip: the map goes back to all of it, wherever the last stage left it.
  useEffect(() => {
    if (!ready || trip.stage !== 'summary') return;
    held.current = false;
    lookAgain.current();
  }, [ready, trip.stage]);

  const selected = selectedId ? trip.places[selectedId] : undefined;
  const selectedStay = selectedId ? trip.stays[selectedId] : undefined;
  const zoom = (delta: number) => mapRef.current?.easeTo({ zoom: (mapRef.current.getZoom() ?? 3) + delta, duration: 250 });

  return (
    <div className={`relative h-full w-full overflow-hidden rounded-3xl bg-[#e8eef0] shadow-card ring-1 ring-sand-200 ${drawing ? '[&_.maplibregl-marker]:pointer-events-none' : ''}`}>
      <div ref={containerRef} dir="ltr" className="h-full w-full" />

      {visible.map((p) =>
        createPortal(
          selectedId !== p.id && (stopInfo.has(p.id) ? !on('stops') : !suggestionsOn) ? null : <Pin
            // Only the day in focus is told stop by stop; a dot carries the number of its day.
            quiet={stopInfo.has(p.id) && !inFocus(stopInfo.get(p.id)!.day) && selectedId !== p.id}
            faded={focusSet.length > 0 && stopInfo.has(p.id) && !inFocus(stopInfo.get(p.id)!.day)}
            named={focusSet.length === 0 && wayStops.has(p.id)}
            place={p}
            stop={stopInfo.get(p.id) ?? null}
            active={hoveredId === p.id || selectedId === p.id}
            onHover={(on) => setHovered(on ? p.id : null)}
            onClick={() => setSelected(selectedId === p.id ? null : p.id)}
          />,
          elementFor(p.id),
          p.id,
        ),
      )}

      {stays.map((s) =>
        createPortal(
          !stayOn(s) && selectedId !== s.id && movingStay?.id !== s.id ? null : <StayPin
            stay={s}
            active={hoveredId === s.id || selectedId === s.id}
            moving={movingStay?.id === s.id}
            onHover={(on) => setHovered(on ? s.id : null)}
            onClick={() => movingStay?.id !== s.id && setSelected(selectedId === s.id ? null : s.id)}
          />,
          elementFor(s.id),
          s.id,
        ),
      )}

      {bases.map((b) =>
        createPortal(
          !basesOn ? null : <div
            className={`base-mark ${planning ? 'base-mark-quiet' : ''}`}
            style={chapterOfDay(b.days[0]) ? { boxShadow: `0 2px 8px rgb(27 36 48 / 0.22), 0 0 0 2.5px ${chapterColor(chapterOfDay(b.days[0])!.index)}` } : undefined}
            title={`הבסיס של ${b.days.length > 1 ? 'ימים' : 'יום'} ${b.days.join(', ')}${chapterOfDay(b.days[0]) ? ` · ${chapterOfDay(b.days[0])!.name}` : ''}`}
          >
            {b.days.map((d) => (
              <i key={d} style={{ background: dayColor(d) }}>
                {d}
              </i>
            ))}
            <span>{b.name}</span>
          </div>,
          elementFor(b.id),
          b.id,
        ),
      )}

      {ends.map((e) =>
        createPortal(
          <div className="end-mark" title={`${e.label}: ${e.name}`}>
            <EndBadge end={e} className="h-6 w-6" />
            <span>{e.name}</span>
          </div>,
          elementFor(e.id),
          e.id,
        ),
      )}

      {spots.map((d) => createPortal(<div className="dest-mark" title={d.name} />, elementFor(d.id), d.id))}

      {/* Zoom */}
      <div className="absolute top-4 left-4 z-40 flex flex-col overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-sand-200">
        <MapButton label="התקרב" onClick={() => zoom(1)}>
          <Plus className="h-4 w-4" />
        </MapButton>
        <div className="h-px bg-sand-200" />
        <MapButton label="התרחק" onClick={() => zoom(-1)}>
          <Minus className="h-4 w-4" />
        </MapButton>
      </div>

      {/* Map style */}
      <div className="absolute top-[108px] left-4 z-40">
        <div className="overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-sand-200">
          <MapButton label="סגנון המפה" onClick={() => setStylesOpen((o) => !o)}>
            <Layers className="h-4 w-4" />
          </MapButton>
        </div>
        {/* Something is off the map: say so, or a missing pin looks like a lost place. */}
        {mapHidden.some((x) => !DEFAULT_MAP_HIDDEN.includes(x)) && <span className="pointer-events-none absolute -top-1 -right-1 h-3 w-3 rounded-full bg-coral-500 ring-2 ring-white" />}
        {stylesOpen && (
          <div dir="rtl" className="animate-rise scroll-soft absolute top-0 left-12 z-50 w-[210px] overflow-y-auto rounded-2xl bg-white p-1.5 shadow-float ring-1 ring-sand-200" style={{ maxHeight: Math.max(160, Math.min(440, (containerRef.current?.clientHeight ?? 520) - 108 - 16)) }}>
            <div className="px-2.5 pt-1.5 pb-1 text-[12px] font-semibold text-ink-500">סגנון המפה</div>
            <div className="grid grid-cols-2 gap-1 px-1 pb-0.5">
              {MAP_STYLES.map((s) => (
                <button
                  key={s.id}
                  onClick={() => useApp.getState().setMapStyle(s.id)}
                  aria-pressed={mapStyle === s.id}
                  title={s.hint}
                  className={`flex items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[13px] font-semibold transition ${mapStyle === s.id ? 'bg-ink-900 text-white' : 'bg-sand-100 text-ink-900 hover:bg-sand-200'}`}
                >
                  {mapStyle === s.id && <Check className="h-3.5 w-3.5" />}
                  {s.label}
                </button>
              ))}
            </div>
            <div className="mx-1 my-1.5 h-px bg-sand-200" />
            <div className="flex items-center px-2.5 pt-1 pb-1 text-[12px] font-semibold text-ink-500">
              <span className="flex-1">מה מוצג במפה</span>
              {mapHidden.length > 0 && (
                <button onClick={() => useApp.setState({ mapHidden: [] })} className="font-semibold text-brand-600 hover:underline">
                  הצג הכול
                </button>
              )}
            </div>
            {MAP_LAYERS.map((l) => (
              <label key={l.id} className="flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-[13px] font-medium text-ink-900 transition hover:bg-sand-100">
                <input type="checkbox" checked={on(l.id)} onChange={() => useApp.getState().toggleMapLayer(l.id)} className="h-4 w-4 accent-[#0e8a7d]" />
                {l.label}
              </label>
            ))}
            {chapters && (
              <label className="flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-[13px] font-medium text-ink-900 transition hover:bg-sand-100" title="נראה במבט על כל הטיול">
                <input type="checkbox" checked={areasOn} onChange={() => setAreasOn((v) => !v)} className="h-4 w-4 accent-[#0e8a7d]" />
                אזורי הפרקים
              </label>
            )}
            <div className="mx-1 my-1.5 h-px bg-sand-200" />
            <label className="flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-[13px] font-medium text-ink-900 transition hover:bg-sand-100">
              <input type="checkbox" checked={jewishOn} onChange={() => setJewishPick(!jewishOn)} className="h-4 w-4 accent-[#0e8a7d]" />
              בתי כנסת ובתי חב״ד
            </label>
            {jewishOn && (
              <div className="px-2.5 pb-1.5 text-[12px] leading-snug text-ink-500">
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#1f4e8c]" /> בית כנסת{jewishCount ? ` (${jewishCount.synagogue})` : ''}</span>
                  <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#e0a216]" /> חב״ד{jewishCount ? ` (${jewishCount.chabad})` : ''}</span>
                </div>
                {jewishNote && <div className="mt-1">{jewishNote}</div>}
                <div className="mt-1 text-[12px]">לפי OpenStreetMap{jewishAsOf ? ` (נכון ל-${jewishAsOf})` : ''}, עשוי להיות חסר או לא מעודכן.</div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* What the synagogue layer is doing: a quiet map must not look like an empty one. */}
      {jewishOn && jewishNote && (jewishPick || !jewishNote.startsWith("התקרבו")) && (
        <div className="absolute bottom-14 left-1/2 z-40 flex max-w-[min(520px,calc(100%-2rem))] -translate-x-1/2 items-center gap-2.5 rounded-2xl bg-white/95 px-3.5 py-2 text-[13px] font-medium text-ink-700 shadow-card ring-1 ring-sand-200 backdrop-blur">
          <span>{jewishNote}</span>
          {!/^מחפש|^התקרבו/.test(jewishNote) && (
            <button onClick={() => setJewishTry((n) => n + 1)} className="shrink-0 rounded-full bg-ink-900 px-3 py-1 text-[12px] font-semibold text-white hover:bg-ink-700">
              נסו שוב
            </button>
          )}
        </div>
      )}

      {ready && ends.map((e) => <EdgeArrow key={e.id} map={mapRef.current} at={e} label={e.name} road={byRoad(trip)} />)}

      {/* Legend */}
      {onTrip && <TripStopsLegend />}
      {!onTrip && (planDays.length > 1 || jewishOn) && pinned.length > spots.length && !drawing && !movingStay && (
        <div className={`absolute top-3 right-3 z-40 flex max-w-[calc(100%-5rem)] items-center gap-x-3 gap-y-1.5 rounded-3xl bg-white/95 p-1.5 text-[13px] font-medium text-ink-700 shadow-card backdrop-blur ${phone ? 'scrollbar-none overflow-x-auto whitespace-nowrap [&_button]:shrink-0' : 'flex-wrap'}`}>
          {planDays.length > 1 && (
            // The days are the legend and the switch: one day at a time, or all of them.
            <span className={`flex items-center gap-1.5 ${phone ? 'py-0.5 ps-0.5' : 'flex-wrap'}`} role="group" aria-label="איזה יום בפוקוס">
              <button
                onClick={() => useApp.getState().showAllDays()}
                aria-pressed={pickedDays.length === 0}
                className={`h-7 rounded-full px-3 text-[13px] font-semibold transition ${pickedDays.length === 0 ? 'bg-ink-900 text-white' : 'text-ink-700 hover:bg-sand-100'}`}
              >
                {chapters ? 'כל הטיול' : 'כל הימים'}
              </button>
              {chapters && !openChapter && chapters.map((c) => (
                <button
                  key={c.id}
                  onClick={() => pickChapter(c)}
                  title={`פרק ${c.index + 1}: ${c.name} · ימים ${c.days[0]}–${c.days[c.days.length - 1]}`}
                  className="flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-semibold text-ink-700 ring-1 ring-sand-200 transition hover:bg-sand-100"
                >
                  <span className="grid h-4.5 min-w-4.5 place-items-center rounded-full px-1 text-[11px] font-bold text-white" style={{ background: chapterColor(c.index) }}>{c.index + 1}</span>
                  <span className="max-w-[11rem] truncate">{c.name}</span>
                </button>
              ))}
              {openChapter && (
                <button onClick={() => pickChapter(openChapter)} title="כל ימי הפרק" className="flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-semibold text-white" style={{ background: chapterColor(openChapter.index) }}>
                  <span className="max-w-[11rem] truncate">{openChapter.name}</span>
                </button>
              )}
              {(chapters ? (openChapter ? planDays.filter((d) => openChapter.days.includes(d)) : []) : planDays).map((d) => (
                <button
                  key={d}
                  onClick={() => {
                    // Days are picked one by one and stay picked until clicked again (day 1 and day 7 together, say).
                    const st = useApp.getState();
                    const pool = openChapter ? openChapter.days : planDays;
                    st.toggleDay(d, pool);
                    if (openChapter && useApp.getState().shownDays === null) st.showDays(openChapter.days);
                  }}
                  aria-pressed={pickedDays.includes(d)}
                  aria-label={`יום ${d}`}
                  title={pickedDays.includes(d) ? `להוריד את יום ${d} מהתצוגה` : `יום ${d}${trip.days[d - 1]?.title ? ` · ${trip.days[d - 1].title}` : ''}`}
                  className={`grid h-7 min-w-7 place-items-center rounded-full px-1 text-[13px] font-bold text-white transition hover:opacity-100 ${pickedDays.includes(d) ? 'mx-0.5 ring-2 ring-ink-900 ring-offset-2' : pickedDays.length === 0 ? '' : 'opacity-40'}`}
                  style={{ background: dayColor(d) }}
                >
                  {d}
                </button>
              ))}
            </span>
          )}
          {((suggestionsOn && visible.some((p) => !stopInfo.has(p.id))) || jewishOn) && (
            <span className="flex shrink-0 items-center gap-3 px-2">
              {suggestionsOn && visible.some((p) => !stopInfo.has(p.id)) && (
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-full border-2 border-ink-700 bg-white" /> הצעות
                </span>
              )}
              {jewishOn && (
                <>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#1f4e8c]" /> בית כנסת
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#e0a216]" /> חב״ד
                  </span>
                </>
              )}
            </span>
          )}
        </div>
      )}

      {movingStay && trip.stays[movingStay.id] && (
        <div className="absolute top-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-ink-900 py-1.5 ps-4 pe-1.5 text-[13px] font-medium text-white shadow-float">
          <span className="max-w-[320px] truncate">מזיזים את הסיכה של {trip.stays[movingStay.id].name}: גררו אותה למקום הנכון</span>
          <button onClick={() => useApp.getState().endMoveStay(true)} className="rounded-full px-2.5 py-1 text-xs font-semibold text-white/80 transition hover:bg-white/15 hover:text-white">
            בטל
          </button>
          <button onClick={() => useApp.getState().endMoveStay()} className="rounded-full bg-white px-3 py-1 text-xs font-bold text-ink-900 transition hover:bg-sand-100">
            סיום
          </button>
        </div>
      )}

      {drawing && (
        <div className="absolute top-4 left-1/2 z-40 flex w-max max-w-[calc(100%-1rem)] -translate-x-1/2 flex-col items-center gap-1.5">
          <div className={`flex items-center gap-2 bg-ink-900 py-1.5 ps-4 pe-1.5 text-[13px] font-medium text-white shadow-float ${phone ? 'flex-wrap justify-center rounded-2xl' : 'rounded-full whitespace-nowrap'}`}>
            <span className={phone ? 'basis-full text-center' : ''}>
              {corners.length < 3
                ? `לחצו על המפה כדי לסמן את פינות האזור${corners.length ? ` · ${corners.length} מתוך 3 לפחות` : ''}`
                : 'עוד לחיצה מוסיפה פינה · לחיצה כפולה סוגרת את האזור'}
            </span>
            {corners.length > 0 && (
              <button onClick={() => setCorners((c) => c.slice(0, -1))} title="בטל את הפינה האחרונה" aria-label="בטל את הפינה האחרונה" className="grid h-6 w-6 place-items-center rounded-full text-white/80 transition hover:bg-white/15 hover:text-white">
                <Undo2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button onClick={() => useApp.getState().stopDrawing()} className="rounded-full px-2.5 py-1 text-xs font-semibold text-white/80 transition hover:bg-white/15 hover:text-white">
              בטל
            </button>
            <button
              onClick={() => finishRef.current()}
              disabled={corners.length < 3}
              className="rounded-full bg-white px-3 py-1 text-xs font-bold text-ink-900 transition hover:bg-sand-100 disabled:opacity-40"
            >
              {drawing.purpose === 'lodging' ? 'סיום וחיפוש לינה' : 'סיום וחיפוש מקומות'}
            </button>
          </div>
          {drawNote && <span className="rounded-full bg-coral-500 px-3 py-1 text-[12px] font-medium text-white shadow-card">{drawNote}</span>}
        </div>
      )}

      {/* What the marks mean, while the whole trip is in view: a number alone does not say it is a day. */}
      {focusSet.length === 0 && !selected && !selectedStay && stopInfo.size > 0 && on('stops') && (
        <div dir="rtl" className="pointer-events-none absolute bottom-11 left-4 z-30 flex max-w-[calc(100%-2rem)] flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-white/92 px-3 py-1.5 text-[12px] font-medium text-ink-700 shadow-card ring-1 ring-sand-200 backdrop-blur short:hidden">
          <span className="flex items-center gap-1.5"><span className="grid h-[18px] min-w-[18px] place-items-center rounded-full text-[11px] font-bold text-white" style={{ background: dayColor(1) }}>1</span>המספר והצבע: היום בטיול</span>
          {!phone && on('routes') && <span className="flex items-center gap-1.5"><svg width="26" height="6" aria-hidden><line x1="2" y1="3" x2="24" y2="3" stroke={dayColor(1)} strokeWidth="3" strokeLinecap="round" strokeDasharray="0.5 5.5" /></svg>מסלול היום</span>}
          {!phone && manyBases && <span className="flex items-center gap-1.5"><svg width="26" height="6" aria-hidden><line x1="1" y1="3" x2="25" y2="3" stroke="#1b2430" strokeOpacity="0.7" strokeWidth="2.4" strokeDasharray="6 4" /></svg>מעבר בין בסיסים</span>}
          {crowded && <span className="flex items-center gap-1.5"><span className="grid h-[18px] w-[18px] place-items-center rounded-full bg-white text-[11px] font-bold text-ink-900 ring-2 ring-ink-400">3</span>כמה מקומות קרובים, לחיצה מקרבת</span>}
        </div>
      )}
      {/* On a phone the words would cover the map's own lines: a round button with the other map buttons, and the bar that opens says what to do. */}
      {phone && !onTrip && !drawing && !selectedStay && !selected && !movingStay && (canFrame || trip.stage === 'attractions') && pinned.length > spots.length && (
        <div className="absolute top-[160px] left-4 z-40 flex flex-col overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-sand-200" style={{ color: canFrame ? STAY_COLOR : '#0b7167' }}>
          <MapButton label={canFrame ? 'סמנו אזור וחפשו בו לינה' : zone ? 'סמנו אזור אחר' : 'סמנו אזור וחפשו בו מקומות'} onClick={() => useApp.getState().startDrawing(canFrame ? 'lodging' : 'attractions')}>
            <PenTool className="h-4 w-4" style={{ color: canFrame ? STAY_COLOR : '#0b7167' }} />
          </MapButton>
          {!canFrame && zone && (
            <>
              <div className="h-px bg-sand-200" />
              <MapButton label="הסר את האזור שסומן" onClick={() => useApp.getState().dispatch({ type: 'set_search_area', shape: null })}>
                <X className="h-4 w-4 text-ink-500" />
              </MapButton>
            </>
          )}
        </div>
      )}
      {!phone && !onTrip && !drawing && !selectedStay && !selected && !movingStay && (canFrame || trip.stage === 'attractions') && pinned.length > spots.length && (
        <div className="absolute bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5">
          <button
            onClick={() => useApp.getState().startDrawing(canFrame ? 'lodging' : 'attractions')}
            title="מסמנים את האזור נקודה אחרי נקודה, ולחיצה כפולה סוגרת אותו"
            className="flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[13px] font-semibold shadow-card ring-1 ring-sand-200 transition hover:ring-2"
            style={{ color: canFrame ? STAY_COLOR : '#0b7167' }}
          >
            <PenTool className="h-4 w-4" /> {canFrame ? 'סמנו אזור וחפשו בו לינה' : zone ? 'סמנו אזור אחר' : 'סמנו אזור וחפשו בו מקומות'}
          </button>
          {!canFrame && zone && (
            <button
              onClick={() => useApp.getState().dispatch({ type: 'set_search_area', shape: null })}
              title="ההצעות הבאות יחזרו להיות לכל האזור"
              className="flex items-center gap-1 rounded-full bg-white px-3 py-2 text-[13px] font-medium text-ink-700 shadow-card ring-1 ring-sand-200 transition hover:text-ink-900"
            >
              <X className="h-3.5 w-3.5" /> הסר את האזור
            </button>
          )}
        </div>
      )}

      {selected && selected.status !== 'rejected' && (
        <PlaceCard place={selected} stop={stopInfo.get(selected.id) ?? null} onClose={() => setSelected(null)} />
      )}

      {selectedStay && selectedStay.status !== 'rejected' && (
        // Keyed by the nights too, so the picker starts from the current choice after any change.
        <StayPanel key={selectedStay.id + selectedStay.nights.join()} stay={selectedStay} onClose={() => setSelected(null)} />
      )}

    </div>
  );
}

function Pin(props: {
  place: Place;
  stop: StopInfo | null;
  active: boolean;
  quiet?: boolean;
  faded?: boolean;
  named?: boolean;
  onHover: (on: boolean) => void;
  onClick: () => void;
}) {
  const { place, stop, active, quiet, faded } = props;
  const Icon = CATEGORY[place.category].icon;
  // "If we manage": a hollow mark in the colour of its day, so it reads as optional.
  const spare = !!stop && place.priority === 'spare';
  return (
    <button
      type="button"
      className={`pin-wrap ${active ? 'pin-active' : ''} ${quiet ? 'pin-wrap-dot' : ''} ${faded && !active ? 'pin-faded' : ''}`}
      title={stop ? `${place.name} · יום ${stop.day}` : place.name}
      aria-label={place.name}
      onMouseEnter={() => props.onHover(true)}
      onMouseLeave={() => props.onHover(false)}
      onClick={(e) => {
        e.stopPropagation();
        props.onClick();
      }}
    >
      {quiet && stop ? (
        <span className={`pin-dot ${spare ? 'pin-spare' : ''}`} style={spare ? { color: dayColor(stop.day), borderColor: dayColor(stop.day) } : { background: dayColor(stop.day) }}>
          {faded ? '' : stop.day}
        </span>
      ) : (
        <span
          className={`pin ${stop ? 'pin-trip' : 'pin-suggested'} ${spare ? 'pin-spare' : ''}`}
          style={stop ? (spare ? { color: dayColor(stop.day), borderColor: dayColor(stop.day) } : { background: dayColor(stop.day) }) : undefined}
        >
          <span>{stop ? stop.order : <Icon size={16} strokeWidth={2.3} />}</span>
        </span>
      )}
      {!quiet && place.category === 'food' && <FoodSeals place={place} size="h-4 w-4" className="absolute -top-1.5 -right-2" />}
      {active ? <span className="pin-label">{place.name}</span> : props.named && quiet && stop && <span className="pin-label pin-label-way">{place.name}</span>}
    </button>
  );
}

/** A place that is out of view, such as the airport: a small sign on the edge, in its direction. A click goes there. */
function EdgeArrow({ map, at, label, road }: { map: maplibregl.Map | null; at: { lat: number; lng: number }; label: string; road: boolean }) {
  const [pos, setPos] = useState<{ x: number; y: number; deg: number } | null>(null);
  useEffect(() => {
    if (!map) return;
    const place = () => {
      const { clientWidth: w, clientHeight: h } = map.getContainer();
      const p = map.project([at.lng, at.lat]);
      // Only from near enough to matter: on a map of a whole country it is simply part of the picture.
      if ((p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h) || map.getZoom() < 8) return setPos(null);
      const [cx, cy] = [w / 2, h / 2];
      const [dx, dy] = [p.x - cx, p.y - cy];
      const k = Math.min((cx - 90) / Math.abs(dx || 1), (cy - 26) / Math.abs(dy || 1));
      const next = { x: Math.round(cx + dx * k), y: Math.round(cy + dy * k), deg: Math.round((Math.atan2(dy, dx) * 180) / Math.PI) };
      setPos((old) => (old && old.x === next.x && old.y === next.y && old.deg === next.deg ? old : next));
    };
    place();
    map.on('move', place);
    map.on('resize', place);
    return () => {
      map.off('move', place);
      map.off('resize', place);
    };
  }, [map, at.lat, at.lng]);
  if (!pos) return null;
  return (
    <button
      onClick={() => map?.flyTo({ center: [at.lng, at.lat], zoom: 11, duration: 900 })}
      title={`${label}: מחוץ לתצוגה. לחיצה מראה במפה`}
      className="absolute z-30 flex max-w-[170px] -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full bg-white/95 py-1 ps-2.5 pe-2 text-[12px] font-semibold text-ink-900 shadow-card transition hover:bg-white"
      style={{ left: pos.x, top: pos.y }}
    >
      {road ? <Car className="h-3.5 w-3.5 shrink-0" /> : <Plane className="h-3.5 w-3.5 shrink-0" />}
      <span className="truncate">{label}</span>
      <ArrowRight className="h-3.5 w-3.5 shrink-0" style={{ transform: `rotate(${pos.deg}deg)` }} />
    </button>
  );
}

function StayPin(props: { stay: Stay; active: boolean; moving?: boolean; onHover: (on: boolean) => void; onClick: () => void }) {
  const { stay, active, moving } = props;
  return (
    <button
      type="button"
      className={`pin-wrap ${active || moving ? 'pin-active' : ''} ${moving ? 'pin-moving' : ''}`}
      title={`לינה: ${stay.name}`}
      aria-label={`לינה: ${stay.name}`}
      onMouseEnter={() => props.onHover(true)}
      onMouseLeave={() => props.onHover(false)}
      onClick={(e) => {
        e.stopPropagation();
        props.onClick();
      }}
    >
      <span className={`pin pin-stay ${stay.status === 'in_trip' ? 'pin-stay-chosen' : ''}`}>
        <span>
          <BedDouble size={16} strokeWidth={2.3} />
        </span>
      </span>
      {/* Where one sleeps is always named; an area still being searched is named when it is looked at. */}
      {active || moving ? (
        <span className="pin-label">{moving ? 'גררו אותי למקום הנכון' : stay.booked ? stay.name : `אזור לינה · ${stay.name}`}</span>
      ) : (
        stay.booked && stay.status === 'in_trip' && <span className="pin-label pin-label-stay" style={{ direction: /^[\u0590-\u07ff]/.test(stay.name) ? 'rtl' : 'ltr' }}>{stay.name}</span>
      )}
    </button>
  );
}

/** Details and actions for the pin the user clicked. */
/** The title of a place's Wikipedia article, from its link: a name maps know. */
function wikiTitleOf(url: string | null): string | null {
  const m = url?.match(/wikipedia\.org\/wiki\/([^?#]+)/);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]).replace(/_/g, ' ').replace(/\s*\(.*?\)/g, '');
  } catch {
    return null;
  }
}

/** Never taller than the map under its row of days: the picture, the name and the days stay in place and the middle scrolls. */
function PlaceCard({ place, stop, onClose }: { place: Place; stop: StopInfo | null; onClose: () => void }) {
  const dispatch = useApp((s) => s.dispatch);
  const [editPhoto, setEditPhoto] = useState(false);
  const duration = formatDuration(place.durationMinutes);
  // What the map knows about the place itself is asked once, when its card is first opened.
  useEffect(() => {
    if (place.details || place.approximate) return;
    const ctl = new AbortController();
    const name = place.lookup ?? wikiTitleOf(place.sourceUrl) ?? place.name;
    fetch(`/api/place/details?name=${encodeURIComponent(name)}&lat=${place.lat}&lng=${place.lng}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.details) useApp.getState().dispatch({ type: 'update_place', placeId: place.id, patch: { details: data.details } });
      })
      .catch(() => {});
    return () => ctl.abort();
  }, [place.id, place.details, place.approximate, place.lookup, place.sourceUrl, place.name, place.lat, place.lng]);
  const facts = place.details;
  const hours = facts?.hours ? (hebrewHours(facts.hours) ?? facts.hours) : null;
  return (
    <div className="animate-rise absolute right-4 bottom-4 z-[35] flex max-h-[calc(100%-5rem)] w-[300px] max-w-[calc(100%-2rem)] flex-col overflow-hidden rounded-3xl bg-white shadow-float ring-1 ring-sand-200">
      <div className="relative shrink-0">
        <PlaceImage place={place} className="h-28 w-full short:h-16" />
        <button
          onClick={onClose}
          aria-label="סגור"
          className="absolute top-2.5 left-2.5 grid h-7 w-7 place-items-center rounded-full bg-black/40 text-white backdrop-blur transition hover:bg-black/60"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2.5} />
        </button>
        <div className="absolute top-2.5 right-2.5">
          {place.custom ? <span className="rounded-full bg-white px-2 py-0.5 text-[12px] font-semibold text-ink-700">מקום שלי</span> : <CategoryTag place={place} solid />}
        </div>
        <button
          onClick={() => setEditPhoto(true)}
          className="absolute right-2.5 bottom-2.5 short:right-auto short:left-12 flex items-center gap-1 rounded-full bg-black/45 px-2.5 py-1 text-[12px] font-semibold text-white backdrop-blur transition hover:bg-black/65"
        >
          <ImagePlus className="h-3 w-3" /> {place.imageUrl ? 'החלף תמונה' : 'הוסף תמונה'}
        </button>
        {editPhoto && (
          <PhotoEditor
            hasPhoto={Boolean(place.imageUrl)}
            onSave={(imageUrl) => dispatch({ type: 'update_place', placeId: place.id, patch: { imageUrl } })}
            onClose={() => setEditPhoto(false)}
          />
        )}
      </div>
      <div className="shrink-0 px-4 pt-3 text-base leading-snug font-bold">{place.name}</div>
      <div className="scroll-soft min-h-0 flex-1 overflow-y-auto px-4 pb-3">
        <p className="mt-1 text-[13px] leading-relaxed text-ink-500">{place.description}</p>
        <FoodFacts place={place} />
        {place.approximate && <p className="mt-1 text-xs font-medium text-coral-600">לא אותר במפה: הסיכה עומדת על הבסיס.</p>}
        <div className="mt-2 flex items-center gap-3 text-xs text-ink-400">
          <label className="flex items-center gap-1" title="כמה זמן אתם רוצים להיות כאן. לפי זה נבנה היום.">
            <Clock className="h-3.5 w-3.5" />
            <select
              value={place.durationMinutes ?? ''}
              onChange={(e) => useApp.getState().dispatch({ type: 'update_place', placeId: place.id, patch: { durationMinutes: e.target.value ? Number(e.target.value) : null } })}
              aria-label="כמה זמן במקום"
              className="cursor-pointer rounded-md bg-sand-100 py-0.5 ps-1 pe-0.5 text-xs font-medium text-ink-700 outline-none hover:bg-sand-200"
            >
              {!place.durationMinutes && <option value="">כמה זמן?</option>}
              {[...new Set([20, 30, 45, 60, 90, 120, 180, 240, 300, 480, ...(place.durationMinutes ? [place.durationMinutes] : [])])]
                .sort((a, b) => a - b)
                .map((m) => (
                  <option key={m} value={m}>
                    {formatDuration(m)}
                  </option>
                ))}
            </select>
          </label>
          {place.sourceUrl && (
            <a
              href={place.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 hover:text-brand-600"
            >
              <ExternalLink className="h-3.5 w-3.5" /> עוד מידע
            </a>
          )}
        </div>
        {place.event && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl bg-violet-50 px-3 py-2 text-xs leading-relaxed text-violet-900">
            <EventTag event={place.event} />
            <span>
              {place.event.mine ? 'האירוע שלכם: היום בנוי סביבו.' : 'תוספת, אם יישאר זמן.'} לפי {place.event.source}
              {place.event.checked ? `, נבדק ב-${place.event.checked.split('-').reverse().join('.')}` : ''}.
              {place.event.url && (
                <a href={place.event.url} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer" className="ms-1 font-semibold underline">
                  לאתר האירוע
                </a>
              )}
            </span>
          </div>
        )}
        {place.guide && (place.guide.hours || place.guide.price || place.guide.site) && (
          <div className="mt-2.5 rounded-xl bg-sand-50 px-3 py-2 text-xs leading-relaxed text-ink-700">
            {place.guide.hours && (
              <div className="flex gap-1.5">
                <span className="shrink-0 font-semibold">שעות:</span>
                <span dir="ltr" className="min-w-0 break-words text-start">{place.guide.hours}</span>
              </div>
            )}
            {place.guide.price && (
              <div className="flex gap-1.5">
                <span className="shrink-0 font-semibold">מחיר:</span>
                <span dir="ltr" className="min-w-0 break-words text-start">{place.guide.price}</span>
              </div>
            )}
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-ink-500">
              <a href={place.guide.url} target="_blank" rel="noreferrer noopener" className="flex items-center gap-1 hover:text-brand-600 hover:underline">
                <ExternalLink className="h-3 w-3" /> לפי {place.guide.source}
                {place.guide.checked ? `, נבדק ב-${place.guide.checked.split('-').reverse().join('.')}` : ''}, ייתכן שלא עדכני
              </a>
              {place.guide.site && (
                <a href={place.guide.site} target="_blank" rel="noreferrer noopener" className="flex items-center gap-1 font-semibold text-brand-600 hover:underline">
                  <ExternalLink className="h-3 w-3" /> לאתר של המקום
                </a>
              )}
            </div>
          </div>
        )}
        {facts && (hours || facts.website || facts.fee !== null || facts.wheelchair) && (
          <div className="mt-2.5 rounded-xl bg-sand-50 px-3 py-2 text-xs leading-relaxed text-ink-700">
            {hours && (
              <div className="flex gap-1.5">
                <span className="shrink-0 font-semibold">פתוח:</span>
                <span dir={hours === facts.hours ? 'ltr' : undefined} className="min-w-0 break-words">{hours}</span>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
              {facts.fee !== null && <span>{facts.fee ? 'כניסה בתשלום' : 'כניסה חופשית'}</span>}
              {facts.wheelchair && <span>{facts.wheelchair === 'yes' ? 'נגיש לכיסא גלגלים' : facts.wheelchair === 'limited' ? 'נגישות חלקית' : 'לא נגיש לכיסא גלגלים'}</span>}
              {facts.website && (
                <a href={facts.website} target="_blank" rel="noreferrer noopener" className="flex items-center gap-1 font-semibold text-brand-600 hover:underline">
                  <ExternalLink className="h-3 w-3" /> האתר הרשמי
                </a>
              )}
            </div>
            <div className="mt-0.5 text-[12px] text-ink-400">לפי OpenStreetMap. עשוי להיות לא מעודכן, כדאי לוודא באתר.</div>
          </div>
        )}

        <PlaceHours key={place.id} place={place} />
      </div>

      <div className="shrink-0 border-t border-sand-200 px-4 py-3">
        <div>
          {stop ? (
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-[13px] font-semibold" style={{ color: dayColor(stop.day) }}>
                <span
                  className="grid h-6 w-6 place-items-center rounded-full text-[12px] font-bold text-white"
                  style={{ background: dayColor(stop.day) }}
                >
                  {stop.order}
                </span>
                יום {stop.day}
              </span>
              <button
                onClick={() => dispatch({ type: 'unassign', placeIds: [place.id] })}
                className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-ink-500 transition hover:bg-coral-50 hover:text-coral-600"
              >
                <Trash2 className="h-3.5 w-3.5" /> הסר מהמסלול
              </button>
            </div>
          ) : (
            <>
              <div className="mb-2 text-xs font-medium text-ink-500">הוסף לטיול — לאיזה יום?</div>
              <DayPicker placeId={place.id} placeName={place.name} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const MOMENTS = [
  { id: 'any', label: 'בכל שעה' },
  { id: 'sunrise', label: 'לזריחה' },
  { id: 'day', label: 'באור יום' },
  { id: 'sunset', label: 'לשקיעה' },
  { id: 'evening', label: 'בערב' },
] as const;

/** When in the day the place belongs, and until when one can go in. Both shape the hours of its day. */
function PlaceHours({ place }: { place: Place }) {
  const dispatch = useApp((s) => s.dispatch);
  const patch = (p: Extract<Parameters<typeof dispatch>[0], { type: 'update_place' }>['patch']) => dispatch({ type: 'update_place', placeId: place.id, patch: p });
  const entry = place.entry;
  const moment = place.evening ? 'evening' : lightOf(place);
  // An hour typed by hand is the user's word: it replaces where the old one was read.
  const type = (key: 'last' | 'closes', value: string) => patch({ entry: { last: entry?.last ?? null, closes: entry?.closes ?? null, season: entry?.season ?? null, source: null, confirmed: true, [key]: value || null } });
  const link = entry?.source && (/^https?:\/\//.test(entry.source) ? entry.source : /^[\w-]+(\.[\w-]+)+$/.test(entry.source) ? `https://${entry.source}` : null);
  const host = link ? new URL(link).hostname.replace(/^www\./, '') : entry?.source;
  const field = 'h-6 rounded-md bg-white px-1 text-xs font-medium text-ink-700 ring-1 ring-sand-300 outline-none focus:ring-2 focus:ring-brand-400';
  return (
    <div className="mt-2.5 text-xs text-ink-500">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <label className="flex items-center gap-1" title="מתי ביום המקום הזה במיטבו. לפי זה היום שומר לו שעה.">
          מתי
          <select
            value={moment}
            onChange={(e) => patch(e.target.value === 'evening' ? { evening: true } : { evening: false, light: e.target.value as Place['light'] })}
            aria-label="מתי ביום"
            className="cursor-pointer rounded-md bg-sand-100 py-0.5 ps-1 pe-0.5 text-xs font-medium text-ink-700 outline-none hover:bg-sand-200"
          >
            {MOMENTS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1">
          כניסה עד
          <input type="time" value={entry?.last ?? ''} onChange={(e) => type('last', e.target.value)} aria-label="כניסה אחרונה" className={field} />
        </label>
        <label className="flex items-center gap-1">
          נסגר
          <input type="time" value={entry?.closes ?? ''} onChange={(e) => type('closes', e.target.value)} aria-label="שעת סגירה" className={field} />
        </label>
      </div>
      <div className="mt-1 text-[12px] text-ink-400">
        {entry ? (
          <>
            {entry.season && (entry.season === 'winter' ? 'שעות חורף. ' : 'שעות קיץ. ')}
            {entry.source ? <>לפי {link ? <a href={link} target="_blank" rel="noreferrer noopener" className="font-semibold text-brand-600 hover:underline">{host}</a> : host}. </> : 'הזנתם בעצמכם. '}
            {!entry.confirmed && <b className="font-semibold text-amber-700">לאמת לפני שמגיעים.</b>}
          </>
        ) : place.details?.hours || place.evening || (place.category !== 'nature' && place.category !== 'culture') ? null : (
          <>שעת כניסה אחרונה לא ידועה: לאמת לפני שמגיעים.</>
        )}
      </div>
    </div>
  );
}

function MapButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className="grid h-9 w-9 place-items-center text-ink-700 transition hover:bg-sand-100"
    >
      {children}
    </button>
  );
}

/** In "I'm on the trip" the map's row is the stops of the day (the days are chosen above the screen): tap one to see it. */
function TripStopsLegend() {
  const trip = useApp((s) => s.trip);
  const mode = useApp((s) => s.tripMode);
  const selectedId = useApp((s) => s.selectedId);
  const dispatch = useApp((s) => s.dispatch);
  const setSelected = useApp((s) => s.setSelected);
  if (!mode) return null;
  const stops = (trip.days.find((d) => d.number === mode.day)?.stops ?? []).map((id) => trip.places[id]).filter(Boolean);
  if (!stops.length) return null;
  const color = dayColor(mode.day);
  const all = () => {
    setSelected(null);
    dispatch({ type: 'focus_map', points: stops.map((p) => ({ lat: p.lat, lng: p.lng })) });
  };
  return (
    <div className="scrollbar-none absolute top-3 right-3 z-40 flex max-w-[calc(100%-5rem)] items-center gap-1.5 overflow-x-auto rounded-3xl bg-white/95 p-1.5 shadow-card backdrop-blur" role="group" aria-label="תחנות היום">
      <button onClick={all} className="h-7 shrink-0 rounded-full bg-ink-900 px-3 text-[13px] font-semibold text-white">
        כל התחנות
      </button>
      {stops.map((p, i) => {
        const on = selectedId === p.id;
        const done = mode.done.includes(p.id);
        return (
          <button
            key={p.id}
            onClick={() => {
              setSelected(p.id);
              dispatch({ type: 'focus_map', points: [{ lat: p.lat, lng: p.lng }] });
            }}
            aria-pressed={on}
            aria-label={`${i + 1}. ${p.name}${done ? ' (היינו)' : ''}`}
            title={p.name}
            className={`grid h-7 min-w-7 shrink-0 place-items-center rounded-full px-1 text-[13px] font-bold text-white transition ${on ? 'mx-0.5 ring-2 ring-ink-900 ring-offset-2' : done ? 'opacity-45 hover:opacity-100' : 'hover:opacity-100'}`}
            style={{ background: color }}
          >
            {done ? '✓' : i + 1}
          </button>
        );
      })}
    </div>
  );
}

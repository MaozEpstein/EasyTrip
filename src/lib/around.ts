import { useEffect, useMemo } from 'react';
import { haversineKm } from '../../shared/geo';
import { LAYERS, OSM_FILTER, type LayerId, type NearbyItem } from '../../shared/layers';
import { useApp } from '../store';

export interface Spot {
  lat: number;
  lng: number;
}

/** The part of the answer we ask for beyond the radius, because the point sent is rounded (about half a kilometre). */
const SLACK_M = 600;
const GRID = 0.005;
const round = (v: number) => Math.round(v / GRID) * GRID;

async function fetchLayer(layer: LayerId, at: Spot, radius: number, signal: AbortSignal): Promise<NearbyItem[] | null> {
  const lat = round(at.lat);
  const lng = round(at.lng);
  const r = Math.min(4000, radius + SLACK_M);
  try {
    if (layer === 'jewish') {
      const dLat = r / 111_320;
      const dLng = r / (111_320 * Math.cos((lat * Math.PI) / 180));
      const q = new URLSearchParams({ south: String(lat - dLat), west: String(lng - dLng), north: String(lat + dLat), east: String(lng + dLng) });
      const res = await fetch(`/api/jewish?${q}`, { signal });
      if (!res.ok) return null;
      const data = (await res.json()) as { sites: { id: string; name: string; lat: number; lng: number; kind: 'synagogue' | 'chabad' }[] };
      return data.sites.map((s) => ({ id: `jewish:${s.id}`, layer, name: s.name || (s.kind === 'chabad' ? 'בית חב״ד' : 'בית כנסת'), lat: s.lat, lng: s.lng, note: s.kind === 'chabad' ? 'בית חב״ד' : 'בית כנסת' }));
    }
    const res = await fetch(`/api/nearby?${new URLSearchParams({ layer, lat: lat.toFixed(3), lng: lng.toFixed(3), r: String(r) })}`, { signal });
    if (!res.ok) return null;
    return ((await res.json()) as { items: NearbyItem[] }).items;
  } catch {
    return null;
  }
}

/**
 * Keeps the open layers filled for the point we look around. Nothing is asked while every layer is closed, and a
 * layer is asked again only when the (rounded) point or the radius changes.
 */
export function useNearbyLoader(at: Spot | null) {
  const on = useApp((s) => s.nearbyOn);
  const radius = useApp((s) => s.nearbyRadius);
  const key = at ? `${round(at.lat).toFixed(3)},${round(at.lng).toFixed(3)}` : '';
  useEffect(() => {
    if (!at || !on.length) return;
    const ctl = new AbortController();
    const { setNearby } = useApp.getState();
    for (const layer of on) {
      setNearby(layer, 'loading', null);
      void fetchLayer(layer, at, radius, ctl.signal).then((items) => {
        if (!ctl.signal.aborted) setNearby(layer, items ? 'ok' : 'error', items);
      });
    }
    return () => ctl.abort();
    // `at` itself changes with every position fix; the rounded key is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on.join(), radius, key]);
}

export interface Shown extends NearbyItem {
  km: number;
}

/** What to show: the items of the open layers within the radius of where we really are, nearest first. */
export function useShownNearby(at: Spot | null): Shown[] {
  const on = useApp((s) => s.nearbyOn);
  const data = useApp((s) => s.nearbyData);
  const radius = useApp((s) => s.nearbyRadius);
  return useMemo(() => {
    if (!at) return [];
    const all = on.flatMap((l) => data[l] ?? []).map((i) => ({ ...i, km: haversineKm(at, i) }));
    return all.filter((i) => i.km * 1000 <= radius).sort((a, b) => a.km - b.km);
    // The position moves a little all the time: distances are recomputed at about 10 m steps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, data, radius, at ? at.lat.toFixed(4) : '', at ? at.lng.toFixed(4) : '']);
}

export const kmLabel = (km: number) => (km < 1 ? `${Math.max(10, Math.round((km * 1000) / 10) * 10)} מ׳` : `${km.toFixed(1)} ק״מ`);
export const walkMinutes = (km: number) => Math.max(1, Math.round((km / 4.5) * 60 * 1.25));
export const LAYER_IDS = LAYERS.map((l) => l.id);
export const isOsmLayer = (id: string) => id in OSM_FILTER;

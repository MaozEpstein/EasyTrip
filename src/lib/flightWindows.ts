import { useEffect, useState } from 'react';
import { airportByCode } from '../../shared/airports';
import { addDaysISO } from '../../shared/flights';
import type { RestSpan } from '../../shared/shabbat';
import type { Trip } from '../../shared/types';
import { locateBase } from '../store';

export interface WindowRow {
  /** Which flight the dates belong to. */
  leg: 'out' | 'back';
  /** Candle lighting and the end, in the clock of each place. */
  dest: RestSpan;
  origin: RestSpan | null;
}

interface Point {
  lat: number;
  lng: number;
}

const originCache = new Map<string, Point | null>();

async function spans(p: Point, start: string, end: string): Promise<RestSpan[] | null> {
  try {
    const q = new URLSearchParams({ lat: String(p.lat), lng: String(p.lng), start, end, out: '40' });
    const res = await fetch(`/api/shabbat?${q}`);
    return res.ok ? ((await res.json()) as { spans: RestSpan[] | null }).spans : null;
  } catch {
    return null;
  }
}

const here = (a: { lat: number | null; lng: number | null } | null): Point | null => (a && a.lat != null && a.lng != null ? { lat: a.lat, lng: a.lng } : null);

/**
 * The Shabbatot and holidays near the dates of the flights, at both ends: a flight should not take off
 * or land inside one. Each end is read in its own clock, so no time zones have to be worked out here.
 */
export function useFlightWindows(trip: Trip): { rows: WindowRow[]; state: 'off' | 'nodate' | 'noplace' | 'loading' | 'ready' | 'failed' } {
  const { out, back } = trip.flights;
  const on = trip.observance.shabbat || trip.observance.holidays;
  const outDay = out.date ?? trip.startDate;
  const backDay = back.date ?? (trip.startDate && trip.daysCount > 0 ? addDaysISO(trip.startDate, trip.daysCount - 1) : null);
  const destPoint = airportByCode(out.toCode) ?? airportByCode(back.fromCode) ?? here(trip.arrival) ?? here(trip.destinationSpots[0] ?? null);
  const originName = trip.origin ?? out.fromName;
  const originAirport = airportByCode(out.fromCode) ?? airportByCode(back.toCode);
  const key = [on, outDay, backDay, destPoint && `${destPoint.lat},${destPoint.lng}`, originAirport?.code, originName].join('|');
  const [result, setResult] = useState<{ key: string; rows: WindowRow[]; failed: boolean } | null>(null);

  useEffect(() => {
    if (!on || (!outDay && !backDay) || !destPoint) return;
    let alive = true;
    (async () => {
      let origin: Point | null = originAirport ?? null;
      if (!origin && originName) {
        if (!originCache.has(originName)) originCache.set(originName, here(await locateBase(originName, null)));
        origin = originCache.get(originName) ?? null;
      }
      const rows: WindowRow[] = [];
      let failed = false;
      for (const [leg, day] of [['out', outDay], ['back', backDay]] as const) {
        if (!day) continue;
        const start = addDaysISO(day, -3);
        const end = addDaysISO(day, 3);
        const [d, o] = await Promise.all([spans(destPoint, start, end), origin ? spans(origin, start, end) : Promise.resolve(null)]);
        if (!d) {
          failed = true;
          continue;
        }
        for (const span of d) rows.push({ leg, dest: span, origin: o?.find((s) => s.fromDate === span.fromDate) ?? null });
      }
      if (alive) setResult({ key, rows, failed });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!on) return { rows: [], state: 'off' };
  if (!outDay && !backDay) return { rows: [], state: 'nodate' };
  if (!destPoint) return { rows: [], state: 'noplace' };
  if (!result || result.key !== key) return { rows: [], state: 'loading' };
  return { rows: result.rows, state: result.failed && result.rows.length === 0 ? 'failed' : 'ready' };
}

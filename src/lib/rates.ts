import { useEffect, useState } from 'react';
import type { Currency } from '../../shared/types';

/** How much of each currency one euro buys, and the day those rates are from. */
export interface Rates {
  date: string;
  rates: Record<Currency, number>;
}

let loaded: Promise<Rates | null> | null = null;
const KEPT = 'easytrip.rates.v1';
function kept(): Rates | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as Rates | null;
    const fine = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n > 0 && n < 1e6;
    // Only whole tables of the four coins are trusted.
    return r && typeof r.date === 'string' && r.rates && (['EUR', 'USD', 'ILS', 'GBP'] as const).every((c) => fine(r.rates[c])) ? r : null;
  } catch {
    return null;
  }
}

/** Exchange rates, fetched once a session and only when asked for. null while loading or when unavailable. */
export function useRates(wanted: boolean): Rates | null {
  const [rates, setRates] = useState<Rates | null>(() => (wanted ? kept() : null));
  useEffect(() => {
    if (!wanted) return;
    loaded ??= fetch('/api/rates')
      .then((r) => (r.ok ? (r.json() as Promise<Rates | null>) : null))
      .catch(() => null)
      // With no signal on the road the last rates read are still good enough for a sum of expenses.
      .then((r) => {
        try {
          if (r) localStorage.setItem(KEPT, JSON.stringify(r));
        } catch {
          /* storage full or off: the rates are still good for this session */
        }
        return r ?? kept();
      });
    let live = true;
    void loaded.then((r) => {
      if (!r) loaded = null;
      if (live) setRates(r);
    });
    return () => {
      live = false;
    };
  }, [wanted]);
  return rates;
}

/** Sums amounts in several currencies into the one that carries the most money. */
export function totalIn(totals: { currency: Currency; amount: number }[], { rates }: Rates): { currency: Currency; amount: number } | null {
  if (totals.some((t) => !(rates[t.currency] > 0))) return null;
  const inEur = totals.map((t) => ({ ...t, eur: t.amount / rates[t.currency] }));
  const main = inEur.reduce((a, b) => (b.eur > a.eur ? b : a)).currency;
  return { currency: main, amount: inEur.reduce((n, t) => n + t.eur, 0) * rates[main] };
}

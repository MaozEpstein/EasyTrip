import { ChevronDown, Layers, LocateFixed, Navigation, Plus, Check } from 'lucide-react';
import { useState } from 'react';
import { GROUPS, LAYERS, layerOf, type LayerId } from '../../shared/layers';
import { openNow } from '../../shared/openNow';
import type { Category, Place } from '../../shared/types';
import { kmLabel, useShownNearby, walkMinutes, type Shown } from '../lib/around';
import { startLive } from '../lib/live';
import { useApp } from '../store';

const RADII = [500, 1000, 2000, 3000];
const walkTo = (p: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat.toFixed(6)},${p.lng.toFixed(6)}&travelmode=walking`;

/**
 * "What is around me", on the trip screen only. Every layer starts closed: nothing is drawn or asked until the traveller
 * opens one. Places come from OpenStreetMap, which is as good as the people who mapped them, and the panel says so.
 */
export function NearbyPanel({ resting }: { resting: boolean }) {
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const day = useApp((s) => s.tripMode?.day ?? null);
  const places = useApp((s) => s.trip.places);
  const on = useApp((s) => s.nearbyOn);
  const status = useApp((s) => s.nearbyStatus);
  const radius = useApp((s) => s.nearbyRadius);
  const center = useApp((s) => s.nearbyCenter);
  const at = useApp((s) => s.nearbyAt);
  const live = useApp((s) => s.live);
  const sel = useApp((s) => s.nearbySel);
  const { toggleLayer, setNearbyRadius, setNearbyCenter, setNearbySel, dispatch } = useApp.getState();
  const shown = useShownNearby(at);
  const loading = on.some((l) => status[l] === 'loading');
  const failed = on.filter((l) => status[l] === 'error');
  const closedCount = openOnly ? shown.filter((i) => openNow(i.hours) === false).length : 0;
  const visible = openOnly ? shown.filter((i) => openNow(i.hours) !== false) : shown;
  const list = more ? visible : visible.slice(0, 12);
  const addToDay = (i: Shown) => {
    if (day === null) return;
    const l = layerOf(i.layer)!;
    const place: Place = {
      id: `n_${i.id.replace(/[^a-z0-9]/gi, '_')}`,
      name: i.name,
      area: '',
      category: CATEGORY[i.layer] ?? 'city',
      description: `נוסף בטיול מהשכבה "${l.label}"${i.note ? `: ${i.note}` : ''}.`,
      durationMinutes: null,
      lat: i.lat,
      lng: i.lng,
      imageUrl: i.image ?? null,
      sourceUrl: null,
      status: 'suggested',
      batch: Date.now(),
      custom: true,
    };
    dispatch({ type: 'show_suggestions', places: [place], replace: false });
    dispatch({ type: 'assign', placeId: place.id, day });
  };
  const inPlan = (i: Shown) => Object.values(places).some((p) => p.status === 'in_trip' && p.id === `n_${i.id.replace(/[^a-z0-9]/gi, '_')}`);

  return (
    <section className="rounded-3xl bg-white shadow-card ring-1 ring-sand-200" aria-label="מה בסביבה">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 px-4 py-3.5 text-start text-[14px] font-extrabold">
        <Layers className="h-4 w-4 text-brand-600" /> מה בסביבה
        {on.length > 0 && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700">{on.length} שכבות פתוחות</span>}
        <ChevronDown className={`ms-auto h-4 w-4 text-ink-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-3 px-4 pb-4">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <div className="flex gap-1 rounded-full bg-sand-100 p-1" role="group" aria-label="סביב מה">
              {(['me', 'stop'] as const).map((c) => (
                <button key={c} onClick={() => setNearbyCenter(c)} aria-pressed={center === c} className={`h-8 rounded-full px-3 font-bold transition ${center === c ? 'bg-white text-ink-900 shadow-card' : 'text-ink-500'}`}>
                  {c === 'me' ? 'סביבי' : 'סביב התחנה הבאה'}
                </button>
              ))}
            </div>
            <div className="flex gap-1 rounded-full bg-sand-100 p-1" role="group" aria-label="רדיוס">
              {RADII.map((r) => (
                <button key={r} onClick={() => setNearbyRadius(r)} aria-pressed={radius === r} className={`h-8 rounded-full px-3 font-bold transition ${radius === r ? 'bg-white text-ink-900 shadow-card' : 'text-ink-500'}`}>
                  {r < 1000 ? `${r} מ׳` : `${r / 1000} ק״מ`}
                </button>
              ))}
            </div>
          </div>

          {center === 'me' && !live.pos && (
            <button onClick={startLive} className="flex w-full items-center gap-2 rounded-2xl bg-blue-50 px-3.5 py-2.5 text-start text-[13px] font-semibold text-blue-800 ring-1 ring-blue-200">
              <LocateFixed className="h-4 w-4 shrink-0" /> כדי לראות מה סביבך צריך לפתוח את המיקום. לחיצה כאן פותחת אותו (המיקום נשאר במכשיר).
            </button>
          )}
          {resting && <p className="rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] leading-snug text-amber-900">היום שבת או חג: כדאי להישאר בטווח הליכה קצר מהלינה.</p>}

          <label className="flex w-fit cursor-pointer items-center gap-2 text-[13px] font-semibold text-ink-700">
            <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} className="h-4 w-4 accent-emerald-600" /> פתוח עכשיו בלבד
          </label>

          {GROUPS.map((g) => (
            <div key={g.id}>
              <div className="mb-1.5 text-[12px] font-bold text-ink-400">{g.label}</div>
              <div className="flex flex-wrap gap-1.5">
                {LAYERS.filter((l) => l.group === g.id).map((l) => {
                  const is = on.includes(l.id);
                  return (
                    <button
                      key={l.id}
                      onClick={() => toggleLayer(l.id)}
                      aria-pressed={is}
                      className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition ${is ? 'text-white shadow-card' : 'bg-white text-ink-700 ring-1 ring-sand-300 hover:ring-ink-400'}`}
                      style={is ? { background: l.color } : undefined}
                    >
                      <span aria-hidden>{l.emoji}</span> {l.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {on.length === 0 && <p className="text-[12.5px] leading-relaxed text-ink-500">השכבות סגורות. פתחו אחת כדי לראות אותה על המפה וברשימה.</p>}
          {loading && <p className="text-[13px] text-ink-500">מחפש…</p>}
          {failed.length > 0 && <p className="text-[13px] text-coral-600">שירות המפות לא ענה עבור: {failed.map((f) => layerOf(f)?.label).join(', ')}. נסו שוב בעוד רגע.</p>}
          {on.length > 0 && !loading && at && shown.length === 0 && failed.length === 0 && <p className="text-[13px] text-ink-500">לא נמצא כלום בטווח הזה. מה שלא מופה ב-OpenStreetMap לא יופיע כאן, אפשר להגדיל את הרדיוס.</p>}

          {openOnly && closedCount > 0 && <p className="text-[12px] text-ink-500">{closedCount} מקומות סגורים עכשיו הוסתרו. מקומות בלי שעות ידועות נשארים ברשימה.</p>}
          {list.length > 0 && (
            <ul className="divide-y divide-sand-100">
              {list.map((i) => (
                <Row key={i.id} item={i} selected={sel === i.id} added={inPlan(i)} onAdd={day !== null && ADDABLE.includes(i.layer) ? () => addToDay(i) : null} onShow={() => {
                  setNearbySel(i.id);
                  dispatch({ type: 'focus_map', points: [{ lat: i.lat, lng: i.lng }] });
                }} />
              ))}
            </ul>
          )}
          {visible.length > 12 && (
            <button onClick={() => setMore((m) => !m)} className="text-[13px] font-semibold text-brand-700 underline-offset-2 hover:underline">
              {more ? 'הצג פחות' : `הצג עוד ${visible.length - 12}`}
            </button>
          )}
          {on.length > 0 && <p className="text-[11.5px] leading-snug text-ink-400">הנתונים מ-OpenStreetMap ומרשימות בתי הכנסת שלנו, ולא תמיד מעודכנים. שעות ופרטים כדאי לוודא במקום.</p>}
        </div>
      )}
    </section>
  );
}

/** Layers whose places are worth a stop in the day. Parking, toilets and the like are not. */
const ADDABLE: LayerId[] = ['vegan', 'kosher', 'sights', 'market', 'jewish', 'supermarket', 'playground'];
const CATEGORY: Partial<Record<LayerId, Category>> = { vegan: 'food', kosher: 'food', sights: 'culture', jewish: 'culture', market: 'city', playground: 'city' };

function Row({ item, selected, onShow, onAdd, added }: { item: Shown; selected: boolean; onShow: () => void; onAdd: (() => void) | null; added: boolean }) {
  const l = layerOf(item.layer)!;
  const open = openNow(item.hours);
  return (
    <li className={`flex items-center gap-2.5 py-2 ${selected ? 'rounded-xl bg-sand-50' : ''}`}>
      <button onClick={onShow} className="flex min-w-0 flex-1 items-center gap-2.5 text-start">
        {item.image ? (
          <img src={item.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-11 w-11 shrink-0 rounded-xl object-cover ring-2" style={{ '--tw-ring-color': l.color } as React.CSSProperties} />
        ) : (
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[17px] ring-2" style={{ background: '#fff', '--tw-ring-color': l.color } as React.CSSProperties} aria-hidden>
            {l.emoji}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold text-ink-900">{item.name}</span>
          <span className="block truncate text-[12px] text-ink-500">
            {open !== null && <b className={open ? 'text-emerald-700' : 'text-coral-600'}>{open ? 'פתוח עכשיו' : 'סגור עכשיו'} · </b>}
            {kmLabel(item.km)} · כ-{walkMinutes(item.km)} דק׳ הליכה{item.note ? ` · ${item.note}` : ''}
          </span>
        </span>
      </button>
      {onAdd && (
        <button onClick={onAdd} disabled={added} aria-label={added ? `${item.name} כבר בתוכנית היום` : `הוסף את ${item.name} לתוכנית היום`} title={added ? 'כבר בתוכנית היום' : 'הוסף לתוכנית היום'} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50 disabled:opacity-60">
          {added ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
        </button>
      )}
      <a href={walkTo(item)} target="_blank" rel="noopener noreferrer" aria-label={`ניווט ברגל אל ${item.name}`} title="ניווט ברגל" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
        <Navigation className="h-4 w-4" />
      </a>
    </li>
  );
}

export type { LayerId };

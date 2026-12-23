import { LifeBuoy, Plus, X } from 'lucide-react';
import { joinsAt } from '../../shared/plan';
import type { Place } from '../../shared/types';
import { formatDuration } from '../lib/meta';
import { useApp } from '../store';
import { FoodMarks } from './FoodMarks';
import { PlaceImage } from './PlaceImage';

/** What is kept aside for a day in case a stop falls through: outside its hours and its way, one tap from joining it. */
export function Backups({ places, day, className = 'mt-2' }: { places: Place[]; day: number; className?: string }) {
  const { dispatch, setHovered, setSelected } = useApp.getState();
  if (!places.length) return null;
  return (
    <div className={`rounded-xl border border-dashed border-ink-300 bg-white/70 px-2.5 py-2 ${className}`}>
      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-700">
        <LifeBuoy className="h-3.5 w-3.5 text-ink-400" /> חלופות, אם משהו לא מסתדר
      </div>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {places.map((p) => (
          <li key={p.id} data-stop={p.id} onMouseEnter={() => setHovered(p.id)} onMouseLeave={() => setHovered(null)} className="flex items-start gap-2">
            <button
              onClick={() => {
                setSelected(p.id);
                dispatch({ type: 'focus_map', points: [{ lat: p.lat, lng: p.lng }] });
              }}
              title="הצגה במפה"
              className="flex min-w-0 flex-1 items-start gap-2 text-start"
            >
              <PlaceImage place={p} className="h-9 w-9 shrink-0 rounded-lg" />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] leading-tight font-semibold text-ink-900">{p.name}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] leading-snug text-ink-500">
                  {formatDuration(p.durationMinutes)}
                  {p.entry?.last && <span>כניסה עד {p.entry.last}</span>}
                  <FoodMarks place={p} />
                </span>
                {p.note && <span className="block text-[12px] leading-snug text-ink-600">{p.note}</span>}
              </span>
            </button>
            <button
              onClick={() => dispatch({ type: 'assign', placeId: p.id, day, position: joinsAt(useApp.getState().trip, day, p) })}
              className="flex shrink-0 items-center gap-0.5 rounded-full bg-sand-100 px-2 py-1 text-[12px] font-semibold text-ink-700 transition hover:bg-sand-200"
            >
              <Plus className="h-3 w-3" /> ליום
            </button>
            <button
              onClick={() => dispatch({ type: 'update_place', placeId: p.id, patch: { backupDay: null } })}
              title="להחזיר להצעות"
              aria-label={`להחזיר את ${p.name} להצעות`}
              className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-ink-400 transition hover:bg-sand-100 hover:text-ink-900"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

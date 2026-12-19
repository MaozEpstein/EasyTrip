import { Plus, Sparkles } from 'lucide-react';
import { dayColor } from '../lib/meta';
import { useApp } from '../store';

/** Day chips for adding a place to the trip: a specific day, a new day, or "let EasyTrip pick". */
export function DayPicker({ placeId, placeName, nearDays, onDone }: { placeId: string; placeName: string; nearDays?: number[]; onDone?: () => void }) {
  // Days spent near the place stand out; the others stay available, a little quieter.
  const far = (d: number) => Boolean(nearDays?.length) && !nearDays!.includes(d);
  const daysCount = useApp((s) => s.trip.daysCount);
  const busy = useApp((s) => s.busy);
  const { dispatch, send } = useApp.getState();
  const days = Array.from({ length: Math.max(daysCount, 1) }, (_, i) => i + 1);

  const assign = (day: number) => {
    dispatch({ type: 'assign', placeId, day });
    onDone?.();
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {days.map((d) => (
        <button
          key={d}
          onClick={() => assign(d)}
          className={`grid h-8 w-8 place-items-center rounded-full text-xs font-bold text-white shadow-sm transition hover:scale-110 hover:opacity-100 ${far(d) ? 'opacity-35' : ''}`}
          style={{ background: dayColor(d) }}
          title={far(d) ? `יום ${d} · בבסיס אחר, רחוק מהמקום הזה` : `יום ${d}`}
          aria-label={`הוסף ליום ${d}`}
        >
          {d}
        </button>
      ))}
      {daysCount >= 1 && daysCount < 30 && (
        <button
          onClick={() => assign(daysCount + 1)}
          className="grid h-8 w-8 place-items-center rounded-full border border-dashed border-ink-300 text-ink-500 transition hover:border-ink-500 hover:text-ink-900"
          title="יום חדש"
          aria-label="הוסף ליום חדש"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      )}
      <button
        disabled={busy}
        onClick={() => {
          onDone?.();
          void send(`הוסף את "${placeName}" לטיול, ביום שהכי מתאים לו גאוגרפית.`);
        }}
        className="flex h-8 items-center gap-1 rounded-full bg-brand-50 px-2.5 text-[12px] font-semibold text-brand-700 transition hover:bg-brand-100 disabled:opacity-40"
        title="תן ל-EasyTrip לבחור את היום"
      >
        <Sparkles className="h-3 w-3" /> בחר לי
      </button>
    </div>
  );
}

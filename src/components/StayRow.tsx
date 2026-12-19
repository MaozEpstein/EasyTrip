import { BedDouble } from 'lucide-react';
import { lodgingSlots } from '../../shared/plan';
import type { Stay, Trip } from '../../shared/types';
import { STAY_COLOR, STAY_TINT, formatNights, stayByNight } from '../lib/meta';
import { useApp } from '../store';

/** Nights in a row that share one answer to "where do we sleep": the same place, the same open part, or no lodging at all. */
export interface NightRun {
  nights: number[];
  stay: Stay | null;
  slot: number | null;
  skipped: boolean;
}

/** The runs by their first night, so each is said once, above the first day that sleeps there. */
export function nightRuns(trip: Trip): Map<number, NightRun> {
  const stays = stayByNight(trip.stays);
  const slots = lodgingSlots(trip);
  const runs = new Map<number, NightRun>();
  let run: NightRun | null = null;
  for (const day of trip.days.slice(0, -1)) {
    const slot = slots.find((s) => s.nights.includes(day.number)) ?? null;
    const skipped = slot?.status === 'skipped';
    const stay = skipped ? null : (stays.get(day.number) ?? null);
    const same = run && run.skipped === skipped && run.stay === stay && (stay !== null || run.slot === (slot?.id ?? null));
    if (run && same) run.nights.push(day.number);
    else runs.set(day.number, (run = { nights: [day.number], stay, slot: slot?.id ?? null, skipped }));
  }
  return runs;
}

/** One thin purple line above the days that sleep in a place. A closed place always shows; what is still open shows from the lodging stage on. */
export function StayRow({ run, className = '' }: { run: NightRun; className?: string }) {
  const stage = useApp((s) => s.trip.stage);
  const { dispatch, setSelected, goToStage } = useApp.getState();
  const { stay, slot, skipped } = run;
  const booked = Boolean(stay?.booked);
  if (!booked && stage !== 'lodging' && stage !== 'attractions' && stage !== 'summary') return null;
  const open = () => {
    if (booked && stay) {
      setSelected(stay.id);
      dispatch({ type: 'focus_map', points: [{ lat: stay.lat, lng: stay.lng }] });
    } else if (slot !== null) goToStage('lodging', slot);
  };
  return (
    <button
      onClick={open}
      title={booked ? `${stay!.name}. לחיצה מראה במפה` : 'לחיצה פותחת את שלב הלינה'}
      className="flex w-full items-center gap-3 rounded-xl px-3 py-1 text-start transition hover:bg-[#f0eafb]"
    >
      <span className={`grid shrink-0 place-items-center ${className || 'w-8'}`}>
        <span
          className={`grid h-6 w-6 place-items-center rounded-lg ${booked ? '' : 'border border-dashed'}`}
          style={booked ? { background: STAY_TINT, color: STAY_COLOR } : { borderColor: STAY_COLOR, color: STAY_COLOR }}
        >
          <BedDouble className="h-3.5 w-3.5" strokeWidth={2.2} />
        </span>
      </span>
      {/* Two lines are allowed: the name of the place is what one looks for, so it is not cut short. */}
      <span className={`line-clamp-2 min-w-0 flex-1 text-[13px] leading-snug ${booked ? 'font-semibold text-ink-900' : 'text-ink-500'}`}>
        <bdi>{skipped ? 'בלי לינה' : booked ? stay!.name : stay ? `מחפשים לינה ב${stay.name}` : 'הלינה עוד פתוחה'}</bdi>
      </span>
      <span className="shrink-0 text-[12px]" style={{ color: STAY_COLOR }}>
        {formatNights(run.nights)}
      </span>
    </button>
  );
}
